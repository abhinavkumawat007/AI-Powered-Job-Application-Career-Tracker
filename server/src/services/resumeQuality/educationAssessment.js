const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  CAREER_STAGE,
  createQualityCheck,
} = require("./resumeQualityConfig");
const {
  FORMAL_DEGREE_REGEX,
  VOCATIONAL_OR_ALT_EDU_REGEX,
} = require("./resumeContentParser");
const { evaluateDateSignals } = require("../ats/dateRecognitionService");

const INSTITUTION_REGEX =
  /\b(?:university|college|institute|school|academy|polytechnic|academy|bootcamp|coursera|edx|udacity|iit|nit|iiit|mit\b|stanford|state\s+u)\b/i;

const FIELD_OR_DISCIPLINE_REGEX =
  /\b(?:computer\s+science|software\s+engineering|information\s+technology|electronics|electrical|mechanical|civil|data\s+science|artificial\s+intelligence|mathematics|physics|commerce|business|management|web\s+development|full[- ]?stack|cs\b|it\b|ece\b|cse\b)\b/i;

const ACADEMIC_CLAIM_CUE_REGEX =
  /\b(?:cgpa|gpa|sgpa|graduat(?:ed|ing|ion)|student|pursuing|university|college|b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|bca|mca|m\.?\s?tech|mba|diploma|polytechnic|bootcamp|vocational)\b/i;

const CERT_CREDENTIAL_REGEX =
  /\b(?:certified|certification|certificate|aws\s+certified|azure|gcp|google\s+cloud|oracle|cisco|ccna|comptia|pmp|scrum|ckad|cka|coursera|udemy|nptel|ibm|meta|microsoft\s+certified|credential)\b/i;

const CERT_ISSUER_OR_DATE_REGEX =
  /\b(?:aws|amazon|microsoft|google|oracle|cisco|comptia|ibm|meta|linux\s+foundation|pmi|coursera|udemy|nptel|edx|20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|valid|issued|expires?)\b/i;

/**
 * Evaluates Education and Qualifications (10 points).
 * Supports formal degrees, expected future graduation dates, vocational/alternative pathways,
 * and treats certifications as strictly optional (Not applicable when absent).
 * Prevents removing weak applicable content from artificially inflating normalized score.
 */
const assessEducationAndQualifications = (parsedResume, { now = new Date() } = {}) => {
  const { parsedSections, sections, careerStage, text } = parsedResume;
  const hasEduHeading = parsedSections.foundSections.includes("education");
  const eduLines = sections.education?.lines || [];
  const eduText = eduLines.join("\n");

  const hasCertHeading = parsedSections.foundSections.includes("certifications");
  const certLines = sections.certifications?.lines || [];
  const certText = certLines.join("\n");

  // Detect academic/alternative claims anywhere so removing an Education heading
  // while leaving incomplete academic claims cannot avoid applicability.
  const hasAcademicClaims =
    hasEduHeading ||
    ACADEMIC_CLAIM_CUE_REGEX.test(text);

  const eduDateSignals = evaluateDateSignals({
    resumeText: eduText,
    sectionBlocks: { education: eduLines },
    foundSections: hasEduHeading ? ["education"] : [],
    now,
  });

  // 1. edu_academic_clarity (7 pts)
  let eduCheck;
  const canExcludeAcademic =
    careerStage.stage === CAREER_STAGE.EXPERIENCED &&
    !hasAcademicClaims &&
    (hasCertHeading || careerStage.nonInternRoleCount >= 1);

  if (canExcludeAcademic) {
    eduCheck = createQualityCheck({
      id: "edu_academic_clarity",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      maxWeight: CRITERIA_WEIGHTS.edu_academic_clarity,
      earnedPoints: 0,
      status: STATUS.NOT_APPLICABLE,
      evidence:
        "No formal education block listed on experienced profile with active work credentials.",
      explanation:
        "Academic details are optional for experienced candidates with established work history when no academic claims are asserted.",
      recommendation: null,
      inapplicableReason:
        "Experienced profile omits formal academic section without asserting unverified academic claims.",
    });
  } else {
    const checkScope = eduText || text;
    const hasQualification =
      FORMAL_DEGREE_REGEX.test(checkScope) ||
      VOCATIONAL_OR_ALT_EDU_REGEX.test(checkScope);
    const hasInstitution = INSTITUTION_REGEX.test(checkScope);
    const hasField = FIELD_OR_DISCIPLINE_REGEX.test(checkScope);
    const hasTimeline =
      Number(eduDateSignals.recognizedCount || 0) >= 1 ||
      /\b(?:expected|pursuing|completed|graduated)\s+(?:[a-z]+\s+)?(?:19|20)\d{2}\b/i.test(checkScope) ||
      /\b(?:19|20)\d{2}\b/.test(eduText);

    let eduPoints = 0;
    let eduStatus = STATUS.FAILED;

    if (!hasEduHeading && eduLines.length === 0) {
      // Missing expected education on early_career/uncertain OR ungrounded academic claim
      eduPoints = 0;
      eduStatus = STATUS.FAILED;
    } else if (hasQualification && (hasInstitution || VOCATIONAL_OR_ALT_EDU_REGEX.test(eduText)) && (hasTimeline || careerStage.stage === CAREER_STAGE.EXPERIENCED)) {
      eduPoints = 7;
      eduStatus = STATUS.PASSED;
    } else if (hasQualification && (hasInstitution || hasTimeline || hasField)) {
      eduPoints = 4;
      eduStatus = STATUS.PARTIALLY_PASSED;
    } else if (eduLines.length >= 1) {
      eduPoints = 2;
      eduStatus = STATUS.PARTIALLY_PASSED;
    }

    eduCheck = createQualityCheck({
      id: "edu_academic_clarity",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      maxWeight: CRITERIA_WEIGHTS.edu_academic_clarity,
      earnedPoints: eduPoints,
      status: eduStatus,
      evidence: !hasEduHeading
        ? "Education section is missing on a profile where academic/qualification context is expected or referenced."
        : `Credential=${hasQualification}, Institution/Provider=${hasInstitution}, Timeline=${hasTimeline} (institution prestige ignored).`,
      explanation:
        "Evaluates clarity of degree, diploma, vocational program, or bootcamp alongside institution and completion/expected dates (ignores institution prestige).",
      recommendation:
        eduStatus === STATUS.PASSED
          ? null
          : "Include clear qualification/degree or training title, institution/provider, and completion or expected graduation timeline.",
    });
  }

  // 2. edu_certifications_training (3 pts) — Strictly optional
  const inlineCertMatches =
    !hasCertHeading &&
    (sections.education?.lines || []).some((l) => CERT_CREDENTIAL_REGEX.test(l));

  let certCheck;
  if (!hasCertHeading && !inlineCertMatches) {
    certCheck = createQualityCheck({
      id: "edu_certifications_training",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      maxWeight: CRITERIA_WEIGHTS.edu_certifications_training,
      earnedPoints: 0,
      status: STATUS.NOT_APPLICABLE,
      evidence: "No certifications or training credentials listed (optional).",
      explanation:
        "Certifications are optional and never penalize candidates when absent.",
      recommendation: null,
      inapplicableReason: "Certifications are optional and not present in this resume.",
    });
  } else {
    const scopeText = certText || (sections.education?.lines || []).join("\n");
    const nonEmptyCertLines = (hasCertHeading ? certLines : (sections.education?.lines || []))
      .filter((l) => l.trim().length >= 4);
    const hasIssuerOrDate = CERT_ISSUER_OR_DATE_REGEX.test(scopeText);

    let certPoints = 0;
    let certStatus = STATUS.FAILED;
    if (nonEmptyCertLines.length >= 1 && hasIssuerOrDate) {
      certPoints = 3;
      certStatus = STATUS.PASSED;
    } else if (nonEmptyCertLines.length >= 1) {
      certPoints = 2;
      certStatus = STATUS.PARTIALLY_PASSED;
    }

    certCheck = createQualityCheck({
      id: "edu_certifications_training",
      category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
      maxWeight: CRITERIA_WEIGHTS.edu_certifications_training,
      earnedPoints: certPoints,
      status: certStatus,
      evidence: `${nonEmptyCertLines.length} certification/training entry/entries found (issuer/date metadata=${hasIssuerOrDate}).`,
      explanation:
        "Evaluates clarity of optional certifications or professional training credentials when provided.",
      recommendation:
        certStatus === STATUS.PASSED
          ? null
          : "Include issuing organization and completion/expiry year for listed certifications.",
    });
  }

  return [eduCheck, certCheck];
};

module.exports = {
  assessEducationAndQualifications,
};
