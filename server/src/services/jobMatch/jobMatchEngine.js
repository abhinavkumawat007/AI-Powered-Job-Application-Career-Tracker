const {
  ENGINE_VERSION,
  MIN_MATCH_COVERAGE,
  REQ_STATUS,
  ELIGIBILITY_STATUS,
  ELIGIBILITY_DISCLOSURE,
  CATEGORY_META,
  METHODOLOGY_NOTE,
  COVERAGE_NOTE,
  roundTwo,
} = require("./jobMatchConfig");
const { parseResumeContent } = require("../resumeQuality/resumeContentParser");
const { parseJobRequirements } = require("./jobRequirementParser");
const { matchTechnicalSkills } = require("./technicalSkillMatcher");
const { matchExperienceAndProjects } = require("./experienceMatcher");
const { matchQualifications } = require("./qualificationMatcher");
const { matchResponsibilities } = require("./responsibilityMatcher");
const { matchSoftSkills } = require("./softSkillMatcher");
const { assessMandatoryEligibility } = require("./eligibilityAssessment");
const { computeScoreTransparency } = require("../../utils/scoreTransparencyUtils");

const normalizeExtractionInput = (input) => {
  if (input && typeof input === "object" && "readable" in input) {
    return input;
  }
  const text = String(input || "").trim();
  const alphaNum = (text.match(/[a-z0-9]/gi) || []).length;
  return {
    status: text ? "ok" : "empty",
    readable: Boolean(text),
    hasMeaningfulText: text.length >= 20 && alphaNum >= 10,
    text,
    pages: text ? [text] : [],
    totalPages: text ? 1 : 0,
    info: {},
    pageInfos: [],
    links: [],
    tablesDetectedCount: 0,
    tableCheckRan: false,
  };
};

/**
 * Aggregates criterion-level outputs across the 6 Job Match categories,
 * preserving full precision until final category/overall reconciliation and checking
 * the 75% minimum coverage threshold before rounding.
 */
const aggregateJobMatchAssessment = ({
  criteria,
  requirementEvaluations = [],
  requiredSkillsSummary = null,
  durationSummary = {},
  eligibility = {
    status: ELIGIBILITY_STATUS.NOT_SPECIFIED,
    disclosure: ELIGIBILITY_DISCLOSURE,
    checks: [],
    mismatchReasons: [],
    insufficientReasons: [],
  },
  meaningfulInputPassed = true,
  isSparseJd = false,
  limitations = [],
  recommendations = [],
  minCoverageThreshold = MIN_MATCH_COVERAGE,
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
      coverage: null,
    };
  }

  for (const crit of criteria) {
    const cat = breakdown[crit.category];
    if (!cat) continue;
    cat.applicableWeight += Number(crit.applicableWeight || 0);
    cat.assessableWeight += Number(crit.assessableWeight || 0);
    cat.earnedPoints += Number(crit.earnedPoints || 0);
  }

  // Raw unrounded totals for accurate threshold and overall score math
  const rawTotalApplicable = Object.values(breakdown).reduce(
    (sum, c) => sum + c.applicableWeight,
    0
  );
  const rawTotalAssessable = Object.values(breakdown).reduce(
    (sum, c) => sum + c.assessableWeight,
    0
  );
  const rawTotalEarned = Object.values(breakdown).reduce(
    (sum, c) => sum + c.earnedPoints,
    0
  );

  for (const cat of Object.values(breakdown)) {
    cat.normalizedScore =
      cat.assessableWeight > 0
        ? Math.min(100, Math.max(0, Math.round((cat.earnedPoints / cat.assessableWeight) * 100)))
        : null;
    cat.coverage =
      cat.applicableWeight > 0
        ? roundTwo((cat.assessableWeight / cat.applicableWeight) * 100)
        : null;
    // Round display category totals consistently
    cat.applicableWeight = roundTwo(cat.applicableWeight);
    cat.assessableWeight = roundTwo(cat.assessableWeight);
    cat.earnedPoints = roundTwo(cat.earnedPoints);
  }

  // Reconcile displayed totals directly with displayed category sums
  const reconciledApplicable = roundTwo(
    Object.values(breakdown).reduce((sum, c) => sum + c.applicableWeight, 0)
  );
  const reconciledAssessable = roundTwo(
    Object.values(breakdown).reduce((sum, c) => sum + c.assessableWeight, 0)
  );
  const reconciledEarned = roundTwo(
    Object.values(breakdown).reduce((sum, c) => sum + c.earnedPoints, 0)
  );

  // Unrounded coverage & transparent score range evaluated prior to rounding
  const transparency = computeScoreTransparency({
    earnedPoints: rawTotalEarned,
    applicableWeight: rawTotalApplicable,
    assessableWeight: rawTotalAssessable,
    gatePassed: Boolean(meaningfulInputPassed),
    unavailableStatus: "insufficient_evidence",
    minCoverageThreshold,
  });

  const unverifiedRequirements = [
    ...criteria
      .filter((c) => c.status === REQ_STATUS.UNVERIFIED)
      .map((c) => ({ id: c.id, category: c.category, reason: c.evidence })),
    ...requirementEvaluations
      .filter((r) => r.status === REQ_STATUS.UNVERIFIED)
      .map((r) => ({ id: r.id, category: r.category, reason: r.explanation })),
  ];

  const inapplicableCategories = criteria
    .filter((c) => c.status === REQ_STATUS.NOT_APPLICABLE)
    .map((c) => ({
      id: c.id,
      category: c.category,
      maxWeight: c.maxWeight,
      reason: c.inapplicableReason || c.evidence,
    }));

  return {
    version: ENGINE_VERSION,
    scoreType: "Job Match Score",
    displayName: "Job Match Relevance (Beta)",
    isBetaHeuristic: transparency.isBetaHeuristic,
    heuristicDisclosure: transparency.heuristicDisclosure,
    methodologyNote: METHODOLOGY_NOTE,
    coverageNote: COVERAGE_NOTE,
    score: transparency.score,
    scoreRange: transparency.scoreRange,
    assessmentStatus: transparency.assessmentStatus,
    assessmentCoverage: transparency.assessmentCoverage,
    rawCoverage: transparency.rawCoverage,
    minCoverageThreshold,
    isSparseJd,
    totals: {
      maxPossibleWeight: 100,
      applicableWeight: reconciledApplicable,
      assessableWeight: reconciledAssessable,
      rawEarnedPoints: reconciledEarned,
      confirmedEarnedPoints: transparency.totals.confirmedEarnedPoints,
      unverifiedWeight: transparency.totals.unverifiedWeight,
    },
    breakdown,
    criteria: criteria.map((c) => ({
      ...c,
      applicableWeight: roundTwo(c.applicableWeight),
      assessableWeight: roundTwo(c.assessableWeight),
      earnedPoints: roundTwo(c.earnedPoints),
    })),
    requiredSkillsSummary,
    requirementEvidence: requirementEvaluations,
    unverifiedRequirements,
    inapplicableCategories,
    experienceSummary: durationSummary,
    eligibility,
    limitations: [...new Set(limitations)],
    recommendations: [...new Set(recommendations)],
  };
};

/**
 * Evaluates independent, deterministic Job Match relevance and mandatory eligibility.
 */
const evaluateJobMatch = (resumeInput, jobDescription, { now = new Date() } = {}) => {
  const extraction = normalizeExtractionInput(resumeInput);
  const parsedResume = parseResumeContent(extraction, { now });
  const parsedJd = parseJobRequirements(jobDescription);

  const resumeGatePassed = parsedResume.meaningfulContent.passed;
  const jdGatePassed = parsedJd.hasAssessableJdContent;

  const baseLimitations = [
    "Resume skills, roles, dates, and qualifications are candidate-reported and not independently verified.",
  ];

  if (!resumeGatePassed || !jdGatePassed) {
    const reasons = [];
    if (!resumeGatePassed) reasons.push(parsedResume.meaningfulContent.reason);
    if (!jdGatePassed) {
      reasons.push(
        "Job description is empty, promotional/marketing-only, or contains no extractable technical, qualification, or responsibility requirements."
      );
    }

    return aggregateJobMatchAssessment({
      criteria: [],
      meaningfulInputPassed: false,
      isSparseJd: parsedJd.isSparseJd,
      limitations: [...baseLimitations, ...reasons],
      eligibility: {
        status: !jdGatePassed
          ? ELIGIBILITY_STATUS.NOT_SPECIFIED
          : ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE,
        disclosure: ELIGIBILITY_DISCLOSURE,
        checks: [],
        mismatchReasons: [],
        insufficientReasons: reasons,
      },
      recommendations: [
        "Provide both a structured text-based resume and a job description listing concrete role requirements or responsibilities.",
      ],
    });
  }

  // 1. Technical skills (Required 40 + Preferred 15) & sanitized proficiency text
  const techResult = matchTechnicalSkills(parsedResume, parsedJd);

  // 2. Relevant experience & duration (25)
  const expResult = matchExperienceAndProjects(
    techResult.cleanedParsedResume,
    parsedJd,
    { now }
  );

  // 3. Education & qualifications (10)
  const qualResult = matchQualifications(
    techResult.cleanedParsedResume,
    parsedJd,
    expResult.durationSummary,
    { now }
  );

  // 4. Role & responsibilities alignment (5)
  const respResult = matchResponsibilities(
    techResult.cleanedParsedResume,
    parsedJd
  );

  // 5. Soft skills (5)
  const softResult = matchSoftSkills(
    techResult.cleanedParsedResume,
    parsedJd
  );

  const allCriteria = [
    techResult.requiredResult.criterion,
    ...expResult.criteria,
    techResult.preferredResult.criterion,
    ...qualResult.criteria,
    respResult.criterion,
    softResult.criterion,
  ];

  const requirementEvaluations = [
    ...techResult.requiredResult.requirementEvaluations,
    ...techResult.preferredResult.requirementEvaluations,
  ];

  // 6. Independent mandatory eligibility assessment
  const durationCriterion = expResult.criteria.find(
    (c) => c.id === "exp_duration_sufficiency"
  );
  const eligibility = assessMandatoryEligibility({
    parsedJd,
    requiredSkillEvaluations: techResult.requiredResult.requirementEvaluations,
    durationCriterion,
    durationSummary: expResult.durationSummary,
    qualificationResult: qualResult,
  });

  // Limitations & actionable deterministic recommendations
  const limitations = [...baseLimitations, ...(parsedJd.ambiguousNotes || [])];
  if (parsedJd.sparseJdNotice) limitations.push(parsedJd.sparseJdNotice);
  if (expResult.durationSummary.hasYearOnlyRelevantDates) {
    limitations.push(
      "One or more relevant employment entries list year-only dates; exact months were conservatively bounded rather than invented."
    );
  }
  if (expResult.durationSummary.hasMissingRelevantDates && parsedJd.experienceExpectation.minYears) {
    limitations.push(
      "Employment entries missing dates cannot establish verified duration toward minimum years of experience."
    );
  }
  if (techResult.excludedLearningLines.length > 0) {
    limitations.push(
      "Statements describing future learning intentions ('interested in/planning to learn') were excluded from current proficiency."
    );
  }

  const recommendations = [];
  if (eligibility.status === ELIGIBILITY_STATUS.DOES_NOT_MEET) {
    recommendations.push(
      `Address mandatory eligibility gap(s): ${eligibility.mismatchReasons[0]}`
    );
  } else if (eligibility.status === ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE) {
    recommendations.push(
      `Clarify missing mandatory evidence where applicable: ${eligibility.insufficientReasons[0]}`
    );
  }
  if (techResult.requiredResult.declaredOnlySkills.length > 0) {
    recommendations.push(
      `Substantiate declared required skill(s) (${techResult.requiredResult.declaredOnlySkills.slice(0, 4).join(", ")}) inside project or work contribution bullets if you have applied them.`
    );
  }
  if (techResult.requiredResult.missingSkills.length > 0) {
    recommendations.push(
      `Learning gap vs. JD requirements: ${techResult.requiredResult.missingSkills.slice(0, 4).join(", ")}. Only highlight existing authentic experience on your resume.`
    );
  }
  if (techResult.preferredResult.missingSkills.length > 0) {
    recommendations.push(
      `Optional/preferred skill gaps (not mandatory): ${techResult.preferredResult.missingSkills.slice(0, 3).join(", ")}.`
    );
  }

  return aggregateJobMatchAssessment({
    criteria: allCriteria,
    requirementEvaluations,
    requiredSkillsSummary: techResult.requiredResult.summary || null,
    durationSummary: expResult.durationSummary,
    eligibility,
    meaningfulInputPassed: true,
    isSparseJd: parsedJd.isSparseJd,
    limitations,
    recommendations,
  });
};

module.exports = {
  evaluateJobMatch,
  aggregateJobMatchAssessment,
};
