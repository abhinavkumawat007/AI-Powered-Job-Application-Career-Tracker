const {
  ELIGIBILITY_STATUS,
  ELIGIBILITY_DISCLOSURE,
  REQ_STATUS,
} = require("./jobMatchConfig");

/**
 * Evaluates explicit mandatory job prerequisites independently of numerical Job Match Score.
 * Precedence:
 * 1. Confirmed mandatory mismatch -> "Does not meet stated requirements"
 * 2. Missing/ambiguous evidence on any mandatory check -> "Insufficient evidence"
 * 3. All mandatory checks passed -> "Meets stated requirements"
 * 4. No explicit mandatory prerequisites in JD -> "Not specified"
 */
const assessMandatoryEligibility = ({
  parsedJd,
  requiredSkillEvaluations,
  durationCriterion,
  durationSummary,
  qualificationResult,
}) => {
  const checks = [];

  // 1. Minimum required professional experience years/months
  const expReq = parsedJd.experienceExpectation;
  if (expReq.mode === "explicit_years" && (expReq.minYears > 0 || expReq.minMonths > 0)) {
    const reqMonths = Number(expReq.minMonths || expReq.minYears * 12);
    if (durationCriterion.status === REQ_STATUS.UNVERIFIED) {
      checks.push({
        id: "elig_min_experience",
        label: `Minimum ${expReq.minYears}+ years relevant experience`,
        status: "insufficient_evidence",
        detail: durationCriterion.evidence,
      });
    } else if (durationCriterion.status === REQ_STATUS.MATCHED) {
      checks.push({
        id: "elig_min_experience",
        label: `Minimum ${expReq.minYears}+ years relevant experience`,
        status: "met",
        detail: durationCriterion.evidence,
      });
    } else {
      checks.push({
        id: "elig_min_experience",
        label: `Minimum ${expReq.minYears}+ years relevant experience`,
        status: "mismatch",
        detail: `Verified relevant experience falls short of stated ${expReq.minYears}+ years (${durationSummary.relevantProfessionalMonths} < ${reqMonths} months).`,
      });
    }
  }

  // 2. Mandatory Degree / Qualification / Completion / Field eligibility (decoupled from numerical score)
  const degReq = qualificationResult.degreeRequirement;
  const degCrit = qualificationResult.criteria.find((c) => c.id === "edu_degree_pathway");
  if (degReq && degReq.priority === "required" && degCrit) {
    const eligOutcome =
      degCrit.eligibilityStatus ||
      (degCrit.confirmedMismatch
        ? "mismatch"
        : degCrit.status === REQ_STATUS.UNVERIFIED
        ? "insufficient_evidence"
        : "met");

    if (eligOutcome === "mismatch" || degCrit.confirmedMismatch) {
      checks.push({
        id: "elig_education",
        label: `Required ${degReq.level} qualification${degReq.requiresCompletedGraduation ? " (completed)" : ""}`,
        status: "mismatch",
        detail: degCrit.evidence,
      });
    } else if (eligOutcome === "insufficient_evidence" || degCrit.status === REQ_STATUS.UNVERIFIED) {
      checks.push({
        id: "elig_education",
        label: `Required ${degReq.level} qualification`,
        status: "insufficient_evidence",
        detail: degCrit.evidence,
      });
    } else if (eligOutcome === "met") {
      const isExpected = Boolean(qualificationResult.candidateEdu?.isExpectedFuture);
      checks.push({
        id: "elig_education",
        label: `Required ${degReq.level} qualification${isExpected ? " (expected)" : ""}`,
        status: "met",
        detail: degCrit.evidence,
      });
    }
  }

  // 3. Mandatory Certifications (missing unmentioned cert = Insufficient evidence; explicit "no certifications" = mismatch)
  for (const cert of qualificationResult.certEvaluations || []) {
    if (!cert.mandatory) continue; // Preferred/optional certs NEVER cause eligibility failure
    if (cert.status === REQ_STATUS.MATCHED) {
      checks.push({
        id: `elig_cert_${cert.key}`,
        label: `Mandatory certification: ${cert.label}`,
        status: "met",
        detail: "Stated certification appears in resume text (candidate-reported).",
      });
    } else if (cert.confirmedAbsent) {
      checks.push({
        id: `elig_cert_${cert.key}`,
        label: `Mandatory certification: ${cert.label}`,
        status: "mismatch",
        detail: `Resume explicitly indicates no certifications held, failing mandatory requirement: ${cert.label}.`,
      });
    } else {
      checks.push({
        id: `elig_cert_${cert.key}`,
        label: `Mandatory certification: ${cert.label}`,
        status: "insufficient_evidence",
        detail: `Mandatory certification '${cert.label}' is not mentioned in resume (missing evidence, not confirmed absence).`,
      });
    }
  }

  // 4. Explicitly mandatory technical skill prerequisites ("Must have...", "Mandatory: ...")
  // Missing unmentioned skill produces "insufficient_evidence" unless resume contains explicit contradictory/unrelated non-proficiency statement.
  for (const reqEval of requiredSkillEvaluations || []) {
    if (!reqEval.isMandatoryPrerequisite) continue;
    const reqName = reqEval.items.map((i) => i.skill).join(" / ");
    if (reqEval.status === REQ_STATUS.UNVERIFIED) {
      checks.push({
        id: `elig_tech_${reqEval.id}`,
        label: `Mandatory prerequisite: ${reqName}`,
        status: "insufficient_evidence",
        detail: "Contradictory or ambiguous requirement terms prevent verifying prerequisite.",
      });
    } else if (reqEval.scoreRatio >= 0.6) {
      checks.push({
        id: `elig_tech_${reqEval.id}`,
        label: `Mandatory prerequisite: ${reqName}`,
        status: "met",
        detail: "Candidate-reported resume evidence satisfies explicit prerequisite (not independently verified).",
      });
    } else {
      checks.push({
        id: `elig_tech_${reqEval.id}`,
        label: `Mandatory prerequisite: ${reqName}`,
        status: "insufficient_evidence",
        detail: `Mandatory prerequisite '${reqName}' was not found in active resume evidence (${reqEval.scoreRatio > 0 ? "weak/unrelated mention only" : "omitted from resume; missing evidence does not confirm absence"}).`,
      });
    }
  }

  let status = ELIGIBILITY_STATUS.NOT_SPECIFIED;
  if (checks.length > 0) {
    if (checks.some((c) => c.status === "mismatch")) {
      status = ELIGIBILITY_STATUS.DOES_NOT_MEET;
    } else if (checks.some((c) => c.status === "insufficient_evidence")) {
      status = ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE;
    } else {
      status = ELIGIBILITY_STATUS.MEETS;
    }
  }

  const mismatchReasons = checks.filter((c) => c.status === "mismatch").map((c) => c.detail);
  const insufficientReasons = checks
    .filter((c) => c.status === "insufficient_evidence")
    .map((c) => c.detail);

  return {
    status,
    disclosure: ELIGIBILITY_DISCLOSURE,
    checks,
    mismatchReasons,
    insufficientReasons,
  };
};

module.exports = {
  assessMandatoryEligibility,
};
