const {
  CATEGORY_META,
  REQ_STATUS,
  roundTwo,
} = require("./jobMatchConfig");
const { analyzeLineDates } = require("../ats/dateRecognitionService");

const LEVEL_RANK = {
  associate_diploma: 1,
  bachelor: 2,
  master: 3,
  phd: 4,
};

const CERTIFICATION_MATCH_PATTERNS = {
  aws_certified: /\baws\s+certified\b/i,
  azure_certified: /\b(?:microsoft\s+)?azure\s+(?:certified|administrator|developer|solutions\s+architect|fundamentals)\b/i,
  gcp_certified: /\b(?:google\s+cloud|gcp)\s+(?:certified|professional|associate)\b/i,
  ckad_cka: /\b(?:ckad|cka|cks|certified\s+kubernetes)\b/i,
  pmp: /\bpmp(?:\s+certification|\s+certified)?\b/i,
  scrum: /\b(?:certified\s+scrum\s+master|csm|psm)\b/i,
  security_plus: /\b(?:comptia\s+security\+|cissp|ceh)\b/i,
  ccna: /\bccna\b/i,
  oracle_cert: /\boracle\s+certified\b/i,
};

const EXPLICIT_NO_CERTS_REGEX =
  /\b(?:no\s+certifications?(?:\s+held)?|certifications?\s*:\s*none|none\s+earned)\b/i;

const DEGREE_PATTERNS = [
  { level: "phd", regex: /\b(?:ph\.?\s?d|doctorate)\b/i },
  {
    level: "master",
    regex: /\b(?:m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|m\.?\s?c\.?a|m\.?\s?s\.?|m\.?\s?b\.?a|master(?:'s)?)\b/i,
  },
  {
    level: "bachelor",
    regex: /\b(?:b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?c\.?a|b\.?\s?a\.?|b\.?\s?com|bachelor(?:'s)?)\b/i,
  },
  {
    level: "associate_diploma",
    regex: /\b(?:diploma|polytechnic|associate\s+degree|bootcamp)\b/i,
  },
];

const EXPECTED_EDUCATION_CUE_REGEX =
  /\b(?:expected|anticipated|pursuing|graduating|ongoing|present|current|till\s+date)\b/i;

/**
 * Extracts highest completed vs expected degree info cleanly, preserving specializations
 * (e.g. "B.Tech Computer Science with Data Science specialization" => computer_science + data_science).
 * Any qualification dated strictly after `now` (or marked expected/pursuing/present) is NEVER classified as completed.
 */
const parseCandidateEducation = (parsedResume, { now = new Date() } = {}) => {
  const eduLines = parsedResume.sections?.education?.lines || [];
  const headerLines = parsedResume.sections?.header?.lines || [];
  const eduText = eduLines.join("\n");
  const fullText = eduText || parsedResume.text;

  let level = null;
  for (const spec of DEGREE_PATTERNS) {
    if (spec.regex.test(fullText)) {
      level = spec.level;
      break;
    }
  }

  const fields = [];
  if (/\b(?:computer\s+science|cs\b|cse\b|software\s+engineering|computing)\b/i.test(fullText)) {
    fields.push("computer_science");
  }
  if (/\b(?:information\s+technology|it\b|information\s+systems)\b/i.test(fullText)) {
    fields.push("information_technology");
  }
  if (/\b(?:data\s+science|artificial\s+intelligence|machine\s+learning|statistics)\b/i.test(fullText)) {
    fields.push("data_science");
  }
  if (/\b(?:engineering|mathematics|stem)\b/i.test(fullText) || fields.length > 0) {
    fields.push("engineering_stem");
  }

  // Inspect degree-level lines and adjacent entry lines inside Education (or header if no Education block)
  const scopeLines = eduLines.length > 0 ? eduLines : headerLines;
  const highestLevelPattern = level
    ? DEGREE_PATTERNS.find((d) => d.level === level)?.regex
    : null;

  let degreeBlockHasFutureDate = false;
  let degreeBlockHasPastCompletedDate = false;
  let degreeBlockHasExpectedCue = false;

  for (let i = 0; i < scopeLines.length; i++) {
    if (!highestLevelPattern || !highestLevelPattern.test(scopeLines[i])) continue;
    // Pair the degree line with its immediate institution/date header line (previous or same line) and score line
    const windowLines = [
      i > 0 ? scopeLines[i - 1] : "",
      scopeLines[i],
      i + 1 < scopeLines.length && !DEGREE_PATTERNS.some((d) => d.regex.test(scopeLines[i + 1]))
        ? scopeLines[i + 1]
        : "",
    ].filter(Boolean);

    let blockFuture = false;
    let blockDatedPast = false;
    let blockCue = false;

    for (const wLine of windowLines) {
      if (EXPECTED_EDUCATION_CUE_REGEX.test(wLine)) blockCue = true;
      const dRes = analyzeLineDates(wLine, now);
      if (dRes.hasFutureDate || dRes.presentCount > 0) {
        blockFuture = true;
      } else if (dRes.recognized.length > 0) {
        blockDatedPast = true;
      }
    }

    if (blockFuture || blockCue) {
      degreeBlockHasFutureDate = degreeBlockHasFutureDate || blockFuture;
      degreeBlockHasExpectedCue = degreeBlockHasExpectedCue || blockCue;
    } else if (blockDatedPast) {
      degreeBlockHasPastCompletedDate = true;
    }
  }

  const fallbackHasFuture =
    Number(parsedResume.dateSignals?.expectedGraduationCount || 0) > 0 ||
    analyzeLineDates(eduText, now).hasFutureDate ||
    EXPECTED_EDUCATION_CUE_REGEX.test(eduText);

  const isExpectedFuture = degreeBlockHasPastCompletedDate
    ? false
    : Boolean(
        degreeBlockHasFutureDate ||
          degreeBlockHasExpectedCue ||
          (!highestLevelPattern && fallbackHasFuture) ||
          (highestLevelPattern && !degreeBlockHasPastCompletedDate && fallbackHasFuture)
      );

  const hasExplicitNoCerts = EXPLICIT_NO_CERTS_REGEX.test(parsedResume.text);

  return {
    hasEducationSection: eduLines.length > 0,
    level,
    rank: level ? LEVEL_RANK[level] : 0,
    fields: [...new Set(fields)],
    isExpectedFuture,
    isCompleted: Boolean(level) && !isExpectedFuture,
    hasExplicitNoCerts,
  };
};

/**
 * Evaluates Education & Qualifications (10 pts: 7 degree/pathway + 3 certifications).
 */
const matchQualifications = (
  parsedResume,
  parsedJd,
  durationSummary,
  { now = new Date() } = {}
) => {
  const { degreeRequirement, certifications } = parsedJd.qualificationExpectation;
  const candidateEdu = parseCandidateEducation(parsedResume, { now });

  // 1. edu_degree_pathway (7 pts)
  let degreeCriterion;
  if (!degreeRequirement) {
    degreeCriterion = {
      id: "edu_degree_pathway",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      label: "Degree / Alternative Qualification Pathway",
      maxWeight: 7,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
      status: REQ_STATUS.NOT_APPLICABLE,
      inapplicableReason: "Job description did not specify a formal degree or qualification requirement.",
      evidence: "Not applicable (no education requirement specified).",
    };
  } else {
    const reqRank = LEVEL_RANK[degreeRequirement.level] || 2;
    const fieldRequired = degreeRequirement.targetFields.length > 0;
    const fieldMatches =
      !fieldRequired ||
      degreeRequirement.targetFields.some((f) => candidateEdu.fields.includes(f));

    if (candidateEdu.rank >= reqRank) {
      if (candidateEdu.isExpectedFuture && degreeRequirement.requiresCompletedGraduation) {
        // Explicit completed degree mismatch
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 7,
          earnedPoints: 0,
          normalizedScore: 0,
          status: REQ_STATUS.MISSING,
          confirmedMismatch: true,
          evidence: `JD explicitly requires completed graduation, while resume shows ongoing/expected degree (${candidateEdu.level}).`,
        };
      } else if (fieldMatches && !candidateEdu.isExpectedFuture) {
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 7,
          earnedPoints: 7,
          normalizedScore: 100,
          status: REQ_STATUS.MATCHED,
          evidence: `Completed ${candidateEdu.level} qualification aligns with JD requirement.`,
        };
      } else {
        // Expected graduation (when completion isn't mandatory) OR related non-exact field
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 7,
          earnedPoints: 5,
          normalizedScore: Math.round((5 / 7) * 100),
          status: REQ_STATUS.PARTIALLY_SUPPORTED,
          evidence: candidateEdu.isExpectedFuture
            ? `Target degree level (${candidateEdu.level}) is expected/in progress rather than completed.`
            : `Degree level (${candidateEdu.level}) met, though field differs from specified disciplines (${degreeRequirement.targetFields.join(", ")}).`,
        };
      }
    } else if (candidateEdu.rank > 0) {
      // Explicit lower qualification present — check equivalent experience pathway if allowed
      if (degreeRequirement.allowsEquivalentExperience) {
        if (degreeRequirement.equivalentExperienceYears !== null) {
          const reqMonths = degreeRequirement.equivalentExperienceYears * 12;
          const metEq = durationSummary.relevantProfessionalMonths >= reqMonths;
          degreeCriterion = {
            id: "edu_degree_pathway",
            category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
            label: "Degree / Alternative Qualification Pathway",
            maxWeight: 7,
            applicableWeight: 7,
            assessableWeight: 7,
            earnedPoints: metEq ? 7 : 0,
            normalizedScore: metEq ? 100 : 0,
            status: metEq ? REQ_STATUS.MATCHED : REQ_STATUS.MISSING,
            confirmedMismatch: !metEq,
            evidence: metEq
              ? `Satisfies stated equivalent experience alternative (${durationSummary.relevantProfessionalMonths}m >= ${reqMonths}m).`
              : `Below stated equivalent experience threshold (${durationSummary.relevantProfessionalMonths}m < ${reqMonths}m).`,
          };
        } else {
          // JD does NOT define how many years equal "equivalent experience" -> Unverified (never invent threshold!)
          degreeCriterion = {
            id: "edu_degree_pathway",
            category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
            label: "Degree / Alternative Qualification Pathway",
            maxWeight: 7,
            applicableWeight: 7,
            assessableWeight: 0,
            earnedPoints: 0,
            normalizedScore: null,
            status: REQ_STATUS.UNVERIFIED,
            evidence:
              "JD allows 'equivalent practical experience' without specifying an explicit year/scope threshold; cannot determine equivalence deterministically.",
          };
        }
      } else {
        // Explicit completed qualification below mandatory minimum without equivalent alternative
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 7,
          earnedPoints: 0,
          normalizedScore: 0,
          status: REQ_STATUS.MISSING,
          confirmedMismatch: true,
          evidence: `Listed qualification (${candidateEdu.level}) is below required ${degreeRequirement.level} level without an accepted alternative pathway.`,
        };
      }
    } else if (degreeRequirement.allowsEquivalentExperience) {
      if (degreeRequirement.equivalentExperienceYears !== null) {
        const reqMonths = degreeRequirement.equivalentExperienceYears * 12;
        const metEq = durationSummary.relevantProfessionalMonths >= reqMonths;
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 7,
          earnedPoints: metEq ? 7 : 0,
          normalizedScore: metEq ? 100 : 0,
          status: metEq ? REQ_STATUS.MATCHED : REQ_STATUS.MISSING,
          confirmedMismatch: !metEq,
          evidence: metEq
            ? `Satisfies explicit equivalent practical experience (${durationSummary.relevantProfessionalMonths}m >= ${reqMonths}m).`
            : `Missing degree and verified equivalent experience (${durationSummary.relevantProfessionalMonths}m < ${reqMonths}m).`,
        };
      } else {
        degreeCriterion = {
          id: "edu_degree_pathway",
          category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
          label: "Degree / Alternative Qualification Pathway",
          maxWeight: 7,
          applicableWeight: 7,
          assessableWeight: 0,
          earnedPoints: 0,
          normalizedScore: null,
          status: REQ_STATUS.UNVERIFIED,
          evidence:
            "JD states degree or equivalent experience without defining an equivalence threshold; marked Unverified.",
        };
      }
    } else {
      // No academic info present in resume -> Unverified (cannot prove mismatch when merely omitted)
      degreeCriterion = {
        id: "edu_degree_pathway",
        category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
        label: "Degree / Alternative Qualification Pathway",
        maxWeight: 7,
        applicableWeight: 7,
        assessableWeight: 0,
        earnedPoints: 0,
        normalizedScore: null,
        status: REQ_STATUS.UNVERIFIED,
        evidence:
          "No formal education details detected in resume to evaluate stated degree requirement.",
      };
    }
  }

  // 2. edu_cert_requirements (3 pts) — equal weight across stated certs
  let certCriterion;
  const certEvaluations = [];

  if (!certifications || certifications.length === 0) {
    certCriterion = {
      id: "edu_cert_requirements",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      label: "Requested Certifications",
      maxWeight: 3,
      applicableWeight: 0,
      assessableWeight: 0,
      earnedPoints: 0,
      normalizedScore: null,
      status: REQ_STATUS.NOT_APPLICABLE,
      inapplicableReason: "Job description did not request specific certifications.",
      evidence: "Not applicable (no certifications requested).",
    };
  } else {
    const unitWeight = 3 / certifications.length;
    let applicable = 0;
    let assessable = 0;
    let earned = 0;

    for (const cert of certifications) {
      applicable += unitWeight;
      const pat = CERTIFICATION_MATCH_PATTERNS[cert.key];
      const matched = pat ? pat.test(parsedResume.text) : false;

      if (matched) {
        assessable += unitWeight;
        earned += unitWeight;
        certEvaluations.push({
          ...cert,
          status: REQ_STATUS.MATCHED,
          confirmedAbsent: false,
          earnedPoints: roundTwo(unitWeight),
        });
      } else {
        // Distinguish unmentioned cert (missing evidence) vs explicitly declared absent
        assessable += unitWeight;
        certEvaluations.push({
          ...cert,
          status: REQ_STATUS.MISSING,
          confirmedAbsent: candidateEdu.hasExplicitNoCerts,
          earnedPoints: 0,
        });
      }
    }

    const norm = assessable > 0 ? Math.round((earned / assessable) * 100) : null;
    certCriterion = {
      id: "edu_cert_requirements",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      label: "Requested Certifications",
      maxWeight: 3,
      applicableWeight: applicable,
      assessableWeight: assessable,
      earnedPoints: earned,
      normalizedScore: norm,
      status:
        norm === 100
          ? REQ_STATUS.MATCHED
          : norm > 0
          ? REQ_STATUS.PARTIALLY_SUPPORTED
          : REQ_STATUS.MISSING,
      evidence: `${certEvaluations.filter((c) => c.status === REQ_STATUS.MATCHED).length}/${certifications.length} requested certification(s) evidenced.`,
    };
  }

  return {
    criteria: [degreeCriterion, certCriterion],
    degreeRequirement,
    candidateEdu,
    certEvaluations,
  };
};

module.exports = {
  matchQualifications,
  parseCandidateEducation,
};
