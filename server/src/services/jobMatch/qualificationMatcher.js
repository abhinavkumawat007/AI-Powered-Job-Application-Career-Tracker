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

const TECHNICAL_RELATED_FIELDS = new Set([
  "computer_science",
  "information_technology",
  "data_science",
  "electrical_electronics",
  "engineering_stem",
]);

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
    regex: /\b(?:m\.?\s?tech|m\.?\s?e\.?|m\.?\s?sc|m\.?\s?c\.?a|m\.?\s?s\.?|m\.?\s?b\.?\s?a|master(?:'s)?(?:\s+of\s+(?:science|arts|engineering|technology|business\s+administration|computer\s+applications))?)\b/i,
  },
  {
    level: "bachelor",
    regex: /\b(?:b\.?\s?tech|b\.?\s?e\.?|b\.?\s?sc|b\.?\s?c\.?a|b\.?\s?a\.?|b\.?\s?s\.?|b\.?\s?com|bachelor(?:'s)?(?:\s+of\s+(?:science|arts|engineering|technology|commerce|computer\s+applications|business\s+administration))?|b\.?\s?b\.?\s?a)\b/i,
  },
  {
    level: "associate_diploma",
    regex: /\b(?:diploma|polytechnic|associate\s+degree|bootcamp)\b/i,
  },
];

const EXPECTED_EDUCATION_CUE_REGEX =
  /\b(?:expected|anticipated|pursuing|graduating|ongoing|present|current|till\s+date)\b/i;

const EXPLICIT_NON_CS_DISCIPLINES = [
  "history",
  "literature",
  "english",
  "political science",
  "sociology",
  "psychology",
  "philosophy",
  "fine arts",
  "music",
  "journalism",
  "commerce",
  "accounting",
  "finance",
  "marketing",
  "business administration",
  "economics",
  "law",
  "medicine",
  "nursing",
  "pharmacy",
  "biology",
  "chemistry",
  "botany",
  "zoology",
  "geography",
  "humanities",
  "liberal arts",
];

const extractFieldsFromDegreeBlock = (blockText) => {
  const cleanText = String(blockText || "");
  const fields = [];

  if (/\b(?:computer\s+science|cs\b|cse\b|software\s+engineering|computing|computational\s+science)\b/i.test(cleanText)) {
    fields.push("computer_science");
  }
  if (/\b(?:information\s+technology|it\b|information\s+systems)\b/i.test(cleanText)) {
    fields.push("information_technology");
  }
  if (/\b(?:data\s+science|artificial\s+intelligence|machine\s+learning|statistics)\b/i.test(cleanText)) {
    fields.push("data_science");
  }
  if (/\b(?:electrical(?:\s+engineering)?|electronics(?:\s+and\s+communication)?|ece\b|eee\b)\b/i.test(cleanText)) {
    fields.push("electrical_electronics");
  }

  // Non-computing engineering disciplines (Mechanical/Civil/Chemical/Aerospace) are distinct from CS/IT/DS
  if (/\b(?:mechanical|civil|chemical|aerospace|structural|metallurg(?:y|ical)|biomedical)\b/i.test(cleanText)) {
    fields.push("mechanical_civil");
  }

  // Only treat generic engineering/mathematics/stem as `engineering_stem` when not solely inside "Computer Science and Engineering" or non-computing branches
  const textWithoutSpecificEng = cleanText.replace(
    /\b(?:computer\s+science\s+(?:&|and)\s+engineering|software\s+engineering|information\s+science\s+(?:&|and)\s+engineering|mechanical\s+engineering|civil\s+engineering|chemical\s+engineering|aerospace\s+engineering|electrical\s+engineering)\b/gi,
    " "
  );
  if (/\b(?:engineering|mathematics|math|stem|physics)\b/i.test(textWithoutSpecificEng)) {
    fields.push("engineering_stem");
  }

  let declaredNonMatchingDiscipline = null;
  for (const label of EXPLICIT_NON_CS_DISCIPLINES) {
    const escaped = label.replace(/\s+/g, "\\s+");
    if (new RegExp(`\\b${escaped}\\b`, "i").test(cleanText)) {
      declaredNonMatchingDiscipline = label;
      break;
    }
  }

  if (!declaredNonMatchingDiscipline && fields.length === 0) {
    // Detect explicit non-technical degree cues such as "B.A.", "B.Com", "MBA", or "Bachelor's in <Discipline>"
    if (/\b(?:b\.?\s?a\.?|bachelor\s+of\s+arts)\b/i.test(cleanText)) {
      declaredNonMatchingDiscipline = "arts/humanities";
    } else if (/\b(?:b\.?\s?com|bachelor\s+of\s+commerce)\b/i.test(cleanText)) {
      declaredNonMatchingDiscipline = "commerce";
    } else if (/\b(?:m\.?\s?b\.?\s?a|b\.?\s?b\.?\s?a)\b/i.test(cleanText)) {
      declaredNonMatchingDiscipline = "business";
    } else {
      const inMatch = cleanText.match(
        /\b(?:bachelor(?:'s)?|master(?:'s)?|ph\.?\s?d|doctorate|diploma|associate\s+degree|b\.?\s?sc|m\.?\s?sc|b\.?\s?tech|m\.?\s?tech)\s+(?:of\s+[a-z]+\s+)?in\s+([A-Za-z][A-Za-z\s&-]{2,32}?)(?:\s*[|,(-]|$)/i
      );
      if (inMatch && inMatch[1]) {
        const candidateDisc = inMatch[1].trim();
        if (candidateDisc && !/^(?:progress|full|part)$/i.test(candidateDisc)) {
          declaredNonMatchingDiscipline = candidateDisc;
        }
      }
    }
  }

  const hasExplicitField = fields.length > 0 || Boolean(declaredNonMatchingDiscipline);

  return {
    fields: [...new Set(fields)],
    declaredNonMatchingDiscipline,
    hasExplicitField,
  };
};

/**
 * Parses EACH candidate degree entry independently so degree level, discipline,
 * institution, and completion status are NEVER conflated across separate credentials.
 */
const parseCandidateEducation = (parsedResume, { now = new Date() } = {}) => {
  const eduLines = parsedResume.sections?.education?.lines || [];
  const headerLines = parsedResume.sections?.header?.lines || [];
  const scopeLines = eduLines.length > 0 ? eduLines : headerLines;

  const degreeLineIndices = [];
  for (let i = 0; i < scopeLines.length; i++) {
    const matchedSpec = DEGREE_PATTERNS.find((spec) => spec.regex.test(scopeLines[i]));
    if (matchedSpec) {
      degreeLineIndices.push({ index: i, level: matchedSpec.level });
    }
  }

  const degreeEntries = [];
  const claimedPrevIndices = new Set();

  for (let idxPos = 0; idxPos < degreeLineIndices.length; idxPos++) {
    const { index: i, level } = degreeLineIndices[idxPos];
    const prevIdx = i - 1;
    const prevIsAnotherDegree = degreeLineIndices.some((d) => d.index === prevIdx);
    const prevIsScoreOrSecondary =
      prevIdx >= 0 &&
      /\b(?:cgpa|gpa|percentage|class\s+x\b|class\s+xii\b|high\s+school|secondary\s+school)\b/i.test(
        scopeLines[prevIdx]
      );

    const windowLines = [];
    if (prevIdx >= 0 && !prevIsAnotherDegree && !prevIsScoreOrSecondary && !claimedPrevIndices.has(prevIdx)) {
      windowLines.push(scopeLines[prevIdx]);
    }
    windowLines.push(scopeLines[i]);

    const nextIdx = i + 1;
    const nextIsAnotherDegree = degreeLineIndices.some((d) => d.index === nextIdx);
    if (
      nextIdx < scopeLines.length &&
      !nextIsAnotherDegree &&
      !/\b(?:class\s+x\b|class\s+xii\b|high\s+school)\b/i.test(scopeLines[nextIdx])
    ) {
      windowLines.push(scopeLines[nextIdx]);
      claimedPrevIndices.add(nextIdx);
    }

    const blockText = windowLines.join("\n");
    let hasFutureDate = false;
    let hasPastDate = false;
    let hasExpectedCue = false;

    for (const wLine of windowLines) {
      if (EXPECTED_EDUCATION_CUE_REGEX.test(wLine)) hasExpectedCue = true;
      const dRes = analyzeLineDates(wLine, now);
      if (dRes.hasFutureDate || dRes.presentCount > 0) {
        hasFutureDate = true;
      } else if (dRes.recognized.length > 0) {
        hasPastDate = true;
      }
    }

    const isExpectedFuture = hasPastDate && !hasFutureDate && !hasExpectedCue
      ? false
      : Boolean(hasFutureDate || hasExpectedCue);

    const fieldInfo = extractFieldsFromDegreeBlock(blockText);

    degreeEntries.push({
      level,
      rank: LEVEL_RANK[level] || 0,
      rawLine: scopeLines[i],
      blockText,
      fields: fieldInfo.fields,
      declaredNonMatchingDiscipline: fieldInfo.declaredNonMatchingDiscipline,
      hasExplicitField: fieldInfo.hasExplicitField,
      isExpectedFuture,
      isCompleted: !isExpectedFuture,
    });
  }

  // Fallback highest entry for legacy metadata fields (`level`, `fields`, `isExpectedFuture`)
  const sortedByRank = [...degreeEntries].sort((a, b) => {
    if (b.rank !== a.rank) return b.rank - a.rank;
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? -1 : 1;
    return 0;
  });
  const primary = sortedByRank[0] || null;

  return {
    hasEducationSection: eduLines.length > 0,
    degreeEntries,
    level: primary ? primary.level : null,
    rank: primary ? primary.rank : 0,
    fields: primary ? primary.fields : [],
    isExpectedFuture: primary ? primary.isExpectedFuture : false,
    isCompleted: primary ? primary.isCompleted : false,
    hasExplicitNoCerts: EXPLICIT_NO_CERTS_REGEX.test(parsedResume.text),
  };
};

/**
 * Evaluates a single candidate degree entry against a JD degree requirement
 * without cross-entry conflation or assuming generic STEM equivalence to CS.
 */
const evaluateSingleDegreeEntry = (entry, degreeRequirement) => {
  const reqRank = LEVEL_RANK[degreeRequirement.level] || 2;
  const targetFields = degreeRequirement.targetFields || [];
  const fieldRequired = targetFields.length > 0;
  const completionOk = !degreeRequirement.requiresCompletedGraduation || entry.isCompleted;

  if (entry.rank < reqRank) {
    return {
      priorityOrder: 1,
      eligibleRankMet: false,
      eligibilityStatus: "mismatch",
      confirmedMismatch: true,
      earnedPoints: 0,
      status: REQ_STATUS.MISSING,
      evidence: `Listed qualification (${entry.level}) is below required ${degreeRequirement.level} level.`,
    };
  }

  let fieldVerdict = "not_required";
  if (fieldRequired) {
    const exactMatch = targetFields.some((f) => entry.fields.includes(f));
    const hasCandidateTech = entry.fields.some((f) => TECHNICAL_RELATED_FIELDS.has(f));
    const targetIsTech = targetFields.some((f) => TECHNICAL_RELATED_FIELDS.has(f));

    if (exactMatch) {
      fieldVerdict = "exact";
    } else if (hasCandidateTech && targetIsTech) {
      fieldVerdict = degreeRequirement.allowsRelatedFields
        ? "accepted_related"
        : "unaccepted_related";
    } else if (entry.declaredNonMatchingDiscipline || entry.hasExplicitField) {
      fieldVerdict = "incompatible";
    } else {
      fieldVerdict = "ambiguous";
    }
  }

  if (!completionOk) {
    return {
      priorityOrder: fieldVerdict === "exact" || fieldVerdict === "accepted_related" || !fieldRequired ? 2 : 1,
      eligibleRankMet: false,
      eligibilityStatus: "mismatch",
      confirmedMismatch: true,
      earnedPoints: 0,
      status: REQ_STATUS.MISSING,
      evidence: `JD explicitly requires completed graduation, while ${entry.level} entry is ongoing/expected.`,
    };
  }

  if (fieldVerdict === "not_required" || fieldVerdict === "exact" || fieldVerdict === "accepted_related") {
    if (!entry.isExpectedFuture) {
      return {
        priorityOrder: 6,
        eligibleRankMet: true,
        eligibilityStatus: "met",
        confirmedMismatch: false,
        earnedPoints: 7,
        status: REQ_STATUS.MATCHED,
        evidence:
          fieldVerdict === "accepted_related"
            ? `Completed ${entry.level} in related technical discipline aligns with JD requirement (${targetFields.join(", ")} or related field).`
            : `Completed ${entry.level} qualification aligns with JD requirement.`,
      };
    }

    return {
      priorityOrder: 5,
      eligibleRankMet: true,
      eligibilityStatus: "met",
      confirmedMismatch: false,
      isExpectedFuture: true,
      earnedPoints: 5,
      status: REQ_STATUS.PARTIALLY_SUPPORTED,
      evidence: `Target degree level (${entry.level}) is expected/in progress rather than completed.`,
    };
  }

  if (fieldVerdict === "unaccepted_related") {
    return {
      priorityOrder: 4,
      eligibleRankMet: false,
      eligibilityStatus: "insufficient_evidence",
      confirmedMismatch: false,
      earnedPoints: 4,
      status: REQ_STATUS.PARTIALLY_SUPPORTED,
      evidence: `Degree level (${entry.level}) met with technical discipline (${entry.fields.join(", ")}), which is not explicitly listed as equivalent to required ${targetFields.join(", ")}.`,
    };
  }

  if (fieldVerdict === "ambiguous") {
    return {
      priorityOrder: 3,
      eligibleRankMet: false,
      eligibilityStatus: "insufficient_evidence",
      confirmedMismatch: false,
      earnedPoints: 4,
      status: REQ_STATUS.PARTIALLY_SUPPORTED,
      evidence: `Degree level (${entry.level}) detected without an explicit academic major/discipline; cannot verify required ${targetFields.join(", ")}.`,
    };
  }

  // Incompatible declared discipline (e.g., BA in History vs mandatory CS bachelor)
  return {
    priorityOrder: 2,
    eligibleRankMet: false,
    eligibilityStatus: "mismatch",
    confirmedMismatch: true,
    earnedPoints: 2,
    status: REQ_STATUS.PARTIALLY_SUPPORTED,
    evidence: `Degree level (${entry.level}) present, but stated discipline (${entry.declaredNonMatchingDiscipline || "non-matching field"}) does not match mandatory ${targetFields.join(", ")} requirement.`,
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
  let evaluatedIsExpectedFuture = candidateEdu.isExpectedFuture;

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
  } else if (candidateEdu.degreeEntries.length > 0) {
    const evaluations = candidateEdu.degreeEntries.map((entry) =>
      evaluateSingleDegreeEntry(entry, degreeRequirement)
    );
    evaluations.sort((a, b) => b.priorityOrder - a.priorityOrder);
    const best = evaluations[0];

    if (best.eligibleRankMet) {
      evaluatedIsExpectedFuture = Boolean(best.isExpectedFuture);
      degreeCriterion = {
        id: "edu_degree_pathway",
        category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
        label: "Degree / Alternative Qualification Pathway",
        maxWeight: 7,
        applicableWeight: 7,
        assessableWeight: 7,
        earnedPoints: best.earnedPoints,
        normalizedScore: Math.round((best.earnedPoints / 7) * 100),
        status: best.status,
        confirmedMismatch: false,
        eligibilityStatus: best.eligibilityStatus,
        evidence: best.evidence,
      };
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
          earnedPoints: metEq ? 7 : Math.min(best.earnedPoints, 2),
          normalizedScore: metEq ? 100 : Math.round((Math.min(best.earnedPoints, 2) / 7) * 100),
          status: metEq ? REQ_STATUS.MATCHED : best.earnedPoints > 0 ? REQ_STATUS.PARTIALLY_SUPPORTED : REQ_STATUS.MISSING,
          confirmedMismatch: !metEq,
          eligibilityStatus: metEq ? "met" : "mismatch",
          evidence: metEq
            ? `Satisfies stated equivalent experience alternative (${durationSummary.relevantProfessionalMonths}m >= ${reqMonths}m).`
            : `${best.evidence} Also below stated equivalent experience threshold (${durationSummary.relevantProfessionalMonths}m < ${reqMonths}m).`,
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
          confirmedMismatch: false,
          eligibilityStatus: "insufficient_evidence",
          evidence:
            "JD allows 'equivalent practical experience' without defining an explicit year/scope threshold; cannot determine alternative equivalence deterministically.",
        };
      }
    } else {
      degreeCriterion = {
        id: "edu_degree_pathway",
        category: CATEGORY_META.EDUCATION_QUALIFICATIONS.id,
        label: "Degree / Alternative Qualification Pathway",
        maxWeight: 7,
        applicableWeight: 7,
        assessableWeight: best.status === REQ_STATUS.UNVERIFIED ? 0 : 7,
        earnedPoints: best.earnedPoints,
        normalizedScore: best.status === REQ_STATUS.UNVERIFIED ? null : Math.round((best.earnedPoints / 7) * 100),
        status: best.status,
        confirmedMismatch: best.confirmedMismatch,
        eligibilityStatus: best.eligibilityStatus,
        evidence: best.evidence,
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
        eligibilityStatus: metEq ? "met" : "mismatch",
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
        confirmedMismatch: false,
        eligibilityStatus: "insufficient_evidence",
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
      confirmedMismatch: false,
      eligibilityStatus: "insufficient_evidence",
      evidence:
        "No formal education details detected in resume to evaluate stated degree requirement.",
    };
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
    candidateEdu: {
      ...candidateEdu,
      isExpectedFuture: evaluatedIsExpectedFuture,
    },
    certEvaluations,
  };
};

module.exports = {
  matchQualifications,
  parseCandidateEducation,
};
