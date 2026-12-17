const {
  CATEGORY_META,
  REQ_STATUS,
  EVIDENCE_WEIGHTS,
  roundTwo,
} = require("./jobMatchConfig");
const { extractSkills } = require("../../utils/skillUtils");
const { stripBulletPrefix } = require("../resumeQuality/resumeContentParser");

// Conservative contextual patterns (never infer personality/ability from writing style)
const SOFT_CONTEXT_PATTERNS = {
  communication:
    /\b(?:authored\s+(?:[a-z]+\s+){0,2}(?:rfcs?|specs?|documentation|docs)|presented\s+(?:findings|architecture|demos?)|wrote\s+(?:technical\s+)?documentation|stakeholder\s+(?:reviews?|alignment|updates)|client\s+(?:communication|demos?))\b/i,
  teamwork:
    /\b(?:collaborated\s+(?:with|across)\s+(?:product|design|backend|frontend|qa|cross[- ]functional|teams?)|paired\s+(?:with|on)|peer\s+code\s+reviews?|cross[- ]functional\s+team)\b/i,
  leadership:
    /\b(?:mentored\s+(?:\d+\s+)?(?:junior|interns?|engineers?|students?|developers?)|led\s+(?:a\s+team|sprint\s+planning|architecture\s+reviews?|migration|team\s+of\s+\d+)|coordinated\s+(?:releases?|team))\b/i,
  problemSolving:
    /\b(?:root[- ]cause\s+analysis|diagnosed\s+and\s+resolved|resolved\s+(?:race\s+conditions?|deadlocks?|bottlenecks?|production\s+incidents?)|mitigated\s+failures?)\b/i,
};

const SOFT_DECLARATION_PATTERNS = {
  communication: /\b(?:(?:strong|good|effective|verbal|written)\s+)?communication(?:\s+skills?)?\b/i,
  teamwork: /\b(?:teamwork|team\s+player|collaboration)\b/i,
  leadership: /\b(?:leadership|mentoring|mentorship)\b/i,
  problemSolving: /\b(?:problem[- ]solving|analytical\s+skills?)\b/i,
};

/**
 * Evaluates Soft Skills (5 points) requested explicitly by the JD.
 * Distinguishes contextual examples (1.0) from bare self-declared claims (0.4);
 * marks unrequested soft skills Not applicable.
 */
const matchSoftSkills = (cleanedParsedResume, parsedJd) => {
  const requested = parsedJd.requestedSoftSkills || [];

  if (requested.length === 0) {
    return {
      criterion: {
        id: "soft_skill_evidence",
        category: CATEGORY_META.SOFT_SKILLS.id,
        label: CATEGORY_META.SOFT_SKILLS.label,
        maxWeight: 5,
        applicableWeight: 0,
        assessableWeight: 0,
        earnedPoints: 0,
        normalizedScore: null,
        coverage: null,
        status: REQ_STATUS.NOT_APPLICABLE,
        inapplicableReason: "Job description did not explicitly request soft skills.",
        evaluations: [],
        evidence: "Not applicable (no soft skill criteria stated in JD).",
      },
    };
  }

  const practicalText = [
    ...(cleanedParsedResume.sections?.experience?.lines || []),
    ...(cleanedParsedResume.sections?.projects?.lines || []),
  ]
    .map(stripBulletPrefix)
    .join("\n");

  const declaredSkillsInResume = extractSkills(cleanedParsedResume.text, {
    category: "soft",
  });

  const unitWeight = 5 / requested.length;
  let applicableWeight = 0;
  let assessableWeight = 0;
  let earnedPoints = 0;
  const evaluations = [];

  for (const req of requested) {
    applicableWeight += unitWeight;
    assessableWeight += unitWeight;

    const ctxPat = SOFT_CONTEXT_PATTERNS[req.key];
    const declPat = SOFT_DECLARATION_PATTERNS[req.key];
    const hasContextual = ctxPat ? ctxPat.test(practicalText) : false;
    const hasDeclared =
      declaredSkillsInResume.includes(req.key) ||
      (declPat ? declPat.test(cleanedParsedResume.text) : false);

    if (hasContextual) {
      earnedPoints += EVIDENCE_WEIGHTS.SOFT_CONTEXTUAL * unitWeight;
      evaluations.push({
        skill: req.name,
        status: REQ_STATUS.MATCHED,
        evidenceTier: "contextual_example",
        earnedPoints: roundTwo(unitWeight),
        note: "Contextual example cited in work/project history (candidate-reported, not an independently verified trait).",
      });
    } else if (hasDeclared) {
      earnedPoints += EVIDENCE_WEIGHTS.SOFT_DECLARED * unitWeight;
      evaluations.push({
        skill: req.name,
        status: REQ_STATUS.PARTIALLY_SUPPORTED,
        evidenceTier: "self_declared",
        earnedPoints: roundTwo(EVIDENCE_WEIGHTS.SOFT_DECLARED * unitWeight),
        note: "Self-declared soft skill without concrete contextual example (limited credit).",
      });
    } else {
      evaluations.push({
        skill: req.name,
        status: REQ_STATUS.MISSING,
        evidenceTier: "missing",
        earnedPoints: 0,
        note: "Not evidenced in resume.",
      });
    }
  }

  const normalizedScore =
    assessableWeight > 0 ? Math.round((earnedPoints / assessableWeight) * 100) : null;

  return {
    criterion: {
      id: "soft_skill_evidence",
      category: CATEGORY_META.SOFT_SKILLS.id,
      label: CATEGORY_META.SOFT_SKILLS.label,
      maxWeight: 5,
      applicableWeight,
      assessableWeight,
      earnedPoints,
      normalizedScore,
      coverage: 100,
      status:
        normalizedScore >= 75
          ? REQ_STATUS.MATCHED
          : normalizedScore > 0
          ? REQ_STATUS.PARTIALLY_SUPPORTED
          : REQ_STATUS.MISSING,
      evaluations,
      evidence: `${evaluations.filter((e) => e.evidenceTier === "contextual_example").length} contextual, ${evaluations.filter((e) => e.evidenceTier === "self_declared").length} self-declared of ${requested.length} requested soft skill(s).`,
    },
  };
};

module.exports = {
  matchSoftSkills,
};
