const {
  ENGINE_VERSION,
  MIN_QUALITY_COVERAGE,
  STATUS,
  CAREER_STAGE,
  CATEGORY_META,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
  BOUNDARY_NOTES,
  roundTwo,
} = require("./resumeQualityConfig");
const { parseResumeContent } = require("./resumeContentParser");
const { assessExperienceAndProjects } = require("./experienceAssessment");
const { assessPracticalSkillEvidence } = require("./skillEvidenceAssessment");
const { assessAchievementsAndImpact } = require("./achievementAssessment");
const { assessWritingClarity } = require("./writingAssessment");
const { assessCompletenessAndOrganization } = require("./completenessAssessment");
const { assessEducationAndQualifications } = require("./educationAssessment");
const { SKILLS } = require("../../utils/skillUtils");
const { computeScoreTransparency } = require("../../utils/scoreTransparencyUtils");

/**
 * Aggregates criterion-level checks into normalized category and overall quality scores,
 * enforcing exact arithmetic reconciliation, unrounded coverage threshold comparison,
 * zero-denominator safety, and meaningful-content verification.
 */
const aggregateQualityChecks = ({
  checks,
  careerStage = { stage: CAREER_STAGE.UNCERTAIN, confidence: "low", reason: "No career-stage context." },
  meaningfulContent = { passed: true, reason: "Verified." },
  limitations = [],
  informationalWarnings = [],
  minCoverageThreshold = MIN_QUALITY_COVERAGE,
}) => {
  const breakdown = {};
  for (const meta of Object.values(CATEGORY_META)) {
    breakdown[meta.id] = {
      category: meta.id,
      label: meta.label,
      maxWeight: meta.maxWeight,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
    };
  }

  let rawApplicable = 0;
  let rawAssessable = 0;
  let rawEarned = 0;

  for (const check of checks) {
    const cat = breakdown[check.category];
    if (!cat) continue;

    if (check.status !== STATUS.NOT_APPLICABLE) {
      rawApplicable += Number(check.maxWeight || 0);
      cat.applicableWeight = roundTwo(cat.applicableWeight + check.maxWeight);
    }

    if (
      check.status === STATUS.PASSED ||
      check.status === STATUS.PARTIALLY_PASSED ||
      check.status === STATUS.FAILED
    ) {
      rawAssessable += Number(check.maxWeight || 0);
      rawEarned += Number(check.earnedPoints || 0);
      cat.assessableWeight = roundTwo(cat.assessableWeight + check.maxWeight);
      cat.earnedPoints = roundTwo(cat.earnedPoints + check.earnedPoints);
    }
  }

  for (const cat of Object.values(breakdown)) {
    cat.normalizedScore =
      cat.assessableWeight > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((cat.earnedPoints / cat.assessableWeight) * 100))
          )
        : null;
  }

  const totalApplicableWeight = roundTwo(rawApplicable);
  const assessableWeight = roundTwo(rawAssessable);
  const rawEarnedPoints = roundTwo(rawEarned);

  const transparency = computeScoreTransparency({
    earnedPoints: rawEarned,
    applicableWeight: rawApplicable,
    assessableWeight: rawAssessable,
    gatePassed: Boolean(meaningfulContent?.passed),
    unavailableStatus: "insufficient_evidence",
    minCoverageThreshold,
  });

  const unverifiedCriteria = checks
    .filter((c) => c.status === STATUS.UNVERIFIED)
    .map((c) => ({
      id: c.id,
      category: c.category,
      maxWeight: c.maxWeight,
      reason: c.evidence,
    }));

  const inapplicableCriteria = checks
    .filter((c) => c.status === STATUS.NOT_APPLICABLE)
    .map((c) => ({
      id: c.id,
      category: c.category,
      maxWeight: c.maxWeight,
      reason: c.inapplicableReason || c.evidence,
    }));

  const recommendations = [
    ...new Set(checks.map((c) => c.recommendation).filter(Boolean)),
  ];

  return {
    version: ENGINE_VERSION,
    scoreType: "Resume Quality Score",
    displayName: "Resume Quality (Beta)",
    isBetaHeuristic: transparency.isBetaHeuristic,
    heuristicDisclosure: transparency.heuristicDisclosure,
    methodologyNote: METHODOLOGY_NOTE,
    coverageNote: COVERAGE_NOTE,
    boundaryNotes: BOUNDARY_NOTES,
    score: transparency.score,
    scoreRange: transparency.scoreRange,
    assessmentStatus: transparency.assessmentStatus,
    assessmentCoverage: transparency.assessmentCoverage,
    rawCoverage: transparency.rawCoverage,
    minCoverageThreshold,
    meaningfulContentGate: meaningfulContent,
    careerStage,
    totals: {
      maxPossibleWeight: 100,
      applicableWeight: totalApplicableWeight,
      assessableWeight,
      rawEarnedPoints,
      confirmedEarnedPoints: transparency.totals.confirmedEarnedPoints,
      unverifiedWeight: transparency.totals.unverifiedWeight,
    },
    breakdown,
    checks,
    unverifiedCriteria,
    inapplicableCriteria,
    limitations: [...new Set(limitations)],
    informationalWarnings: [...new Set(informationalWarnings)],
    recommendations,
  };
};

/**
 * Evaluates independent Resume Quality Score from an extracted PDF/text payload.
 * Never depends on AI providers, ATS Compatibility deductions, or personal/demographic fields.
 */
const evaluateResumeQuality = (extraction, { now = new Date() } = {}) => {
  const parsedResume = parseResumeContent(extraction, { now });
  const dictionarySize = Object.keys(SKILLS).length;

  const standardLimitations = [
    "Candidate-reported achievements and responsibilities cannot be independently verified for truthfulness.",
    "Nuanced grammar, prose elegance, and semantic tone remain Unverified in deterministic scoring.",
  ];

  // Fail fast cleanly on unreadable or insufficient/irrelevant documents without pretending partial content passes
  if (!parsedResume.meaningfulContent.passed) {
    return aggregateQualityChecks({
      checks: [],
      careerStage: parsedResume.careerStage,
      meaningfulContent: parsedResume.meaningfulContent,
      limitations: [
        ...standardLimitations,
        parsedResume.meaningfulContent.reason,
      ],
      informationalWarnings: [],
    });
  }

  const expChecks = assessExperienceAndProjects(parsedResume);
  const skillResult = assessPracticalSkillEvidence(parsedResume);
  const achChecks = assessAchievementsAndImpact(parsedResume);
  const writingResult = assessWritingClarity(parsedResume);
  const orgChecks = assessCompletenessAndOrganization(parsedResume);
  const eduChecks = assessEducationAndQualifications(parsedResume, { now });

  const checks = [
    ...expChecks,
    ...skillResult.checks,
    ...achChecks,
    ...writingResult.checks,
    ...orgChecks,
    ...eduChecks,
  ];

  const limitations = [...standardLimitations];
  if (skillResult.dictionaryLimitationDisclosed) {
    limitations.push(
      `Skill evidence coverage reflects CareerAI's ${dictionarySize}-entry canonical dictionary; ${skillResult.unfamiliarItemsCount} unrecognized technology term(s) were not penalized.`
    );
  }
  if (parsedResume.careerStage.stage === CAREER_STAGE.UNCERTAIN) {
    limitations.push(
      `Career stage is uncertain (${parsedResume.careerStage.uncertaintyReason}); evaluated using neutral criteria.`
    );
  }

  return aggregateQualityChecks({
    checks,
    careerStage: parsedResume.careerStage,
    meaningfulContent: parsedResume.meaningfulContent,
    limitations,
    informationalWarnings: writingResult.informationalWarnings,
  });
};

module.exports = {
  evaluateResumeQuality,
  aggregateQualityChecks,
};
