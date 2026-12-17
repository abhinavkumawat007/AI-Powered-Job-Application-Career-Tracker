import { toDisplayText, toStringList, normalizeSkillEvidenceList } from "./safeRender.js";

export const ASSESSMENT_STORAGE_PREFIX = "careerai_assessment_summary_v1";

export const CRITERION_LABELS = {
  // Parse Readiness Criteria
  ext_pdf_readable: "PDF File Readability",
  ext_meaningful_text: "Extracted Meaningful Text",
  ext_encoding_integrity: "Character Encoding Integrity",
  ext_word_continuity: "Word Continuity & Spacing",
  sec_core_headings: "Core Section Headings",
  sec_heading_isolation: "Section Heading Isolation",
  lay_column_interleaving: "Multi-Column Layout Safety",
  lay_extraction_sequence: "Reading Order Sequence",
  lay_overlapping_text: "Overlapping Text Check",
  lay_visual_alignment: "Text Positioning & Boundary Integrity",
  cnt_email: "Email Address Extraction",
  cnt_phone: "Phone Number Parsing",
  cnt_profile_links: "Profile & Portfolio Links",
  dt_valid_formats: "Date Format Parseability",
  dt_field_association: "Date-to-Role Association",
  fs_metadata_permissions: "PDF Metadata & Permissions",
  fs_interactive_layers: "PDF Interactive Form Layers",
  fs_page_processing: "Page Structure Processing",

  // Resume Quality Criteria
  exp_purpose_scope: "Project / Role Purpose & Scope",
  exp_responsibilities: "Individual Responsibilities & Actions",
  exp_methods_tools: "Applied Methods & Technologies",
  exp_technical_depth: "Engineering Depth & Challenge Detail",
  skl_dedicated_inventory: "Dedicated Skills Inventory",
  skl_practical_context: "Practical Skill Evidence",
  skl_section_alignment: "Skills-to-Work Consistency",
  ach_concrete_outcomes: "Concrete Outcomes & Deliverables",
  ach_impact_evidence_depth: "Impact Evidence Depth",
  wrt_conciseness_clarity: "Bullet Clarity & Conciseness",
  wrt_uniqueness_conciseness: "Uniqueness & Keyword Discipline",
  wrt_grammar_nuance: "Grammar & Writing Fluency",
  cmp_core_sections: "Core Section Completeness",
  cmp_structure_balance: "Section Structural Balance",
  edu_academic_foundation: "Education & Qualifications",
  edu_certifications_training: "Certifications & Training (Optional)",

  // Job Match Criteria
  req_technical_skills: "Required Technical Skills",
  pref_skills_alignment: "Preferred Skills Alignment",
  exp_relevance_alignment: "Relevant Experience & Projects",
  exp_duration_sufficiency: "Experience Duration Sufficiency",
  edu_degree_pathway: "Education & Degree Pathway",
  edu_cert_requirements: "Certification Requirements",
  resp_activity_alignment: "Role & Responsibilities Alignment",
  soft_skill_evidence: "Soft Skill Evidence",
};

export function getCriterionLabel(id, fallbackLabel = "") {
  const cleanId = toDisplayText(id);
  if (cleanId && CRITERION_LABELS[cleanId]) {
    return CRITERION_LABELS[cleanId];
  }
  const cleanFallback = toDisplayText(fallbackLabel);
  if (cleanFallback && cleanFallback !== cleanId) {
    return cleanFallback;
  }
  return cleanId
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const STRICT_NUMERIC_STR_REGEX = /^-?\d+(?:\.\d+)?$/;

function parseStrictNumericInput(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || !STRICT_NUMERIC_STR_REGEX.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Safely normalizes a nullable score (0–100).
 * Preserves legitimate 0 scores and preserves null (never coerces null, booleans, arrays, or objects -> 0).
 */
export function toNullableScore(value) {
  const num = parseStrictNumericInput(value);
  if (num === null) return null;
  return Math.min(100, Math.max(0, Math.round(num)));
}

/**
 * Safely parses a finite number while rejecting null, undefined, booleans, arrays, objects, and non-numeric strings.
 */
export function toFiniteNumber(value, fallback = 0) {
  const num = parseStrictNumericInput(value);
  if (num === null) return fallback;
  return Math.round(num * 100) / 100;
}

/**
 * Returns the browser's valid IANA timezone identifier with explicit fallback to "UTC".
 */
export function getBrowserTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (typeof tz === "string" && tz.trim().length > 0) {
      // Confirm timezone is accepted by Intl
      Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
      return tz.trim();
    }
  } catch {
    // Fallback cleanly below
  }
  return "UTC";
}

function normalizeBreakdownMap(rawBreakdown) {
  if (!rawBreakdown || typeof rawBreakdown !== "object") return [];
  return Object.entries(rawBreakdown)
    .map(([key, cat]) => {
      if (!cat || typeof cat !== "object") return null;
      return {
        category: toDisplayText(cat.category, key),
        label: toDisplayText(cat.label, key),
        maxWeight: toFiniteNumber(cat.maxWeight, 0),
        applicableWeight: toFiniteNumber(cat.applicableWeight, 0),
        assessableWeight: toFiniteNumber(cat.assessableWeight, 0),
        earnedPoints: toFiniteNumber(cat.earnedPoints, 0),
        normalizedScore: toNullableScore(cat.normalizedScore),
        coverage:
          cat.coverage === null || cat.coverage === undefined
            ? cat.applicableWeight > 0
              ? toFiniteNumber((cat.assessableWeight / cat.applicableWeight) * 100, 0)
              : null
            : toFiniteNumber(cat.coverage, null),
      };
    })
    .filter(Boolean);
}

function normalizeCriterionChecks(rawChecks) {
  if (!Array.isArray(rawChecks)) return [];
  return rawChecks
    .map((chk) => {
      if (!chk || typeof chk !== "object") return null;
      return {
        id: toDisplayText(chk.id),
        category: toDisplayText(chk.category),
        label: getCriterionLabel(chk.id, chk.label),
        maxWeight: toFiniteNumber(chk.maxWeight, 0),
        applicableWeight:
          chk.applicableWeight === undefined
            ? null
            : toFiniteNumber(chk.applicableWeight, 0),
        assessableWeight:
          chk.assessableWeight === undefined
            ? null
            : toFiniteNumber(chk.assessableWeight, 0),
        earnedPoints: toFiniteNumber(chk.earnedPoints, 0),
        normalizedScore: toNullableScore(chk.normalizedScore),
        status: toDisplayText(chk.status, "Unverified"),
        evidence: toDisplayText(chk.evidence),
        explanation: toDisplayText(chk.explanation),
        recommendation: chk.recommendation ? toDisplayText(chk.recommendation) : null,
        inapplicableReason: chk.inapplicableReason
          ? toDisplayText(chk.inapplicableReason)
          : null,
        matchedActivities: toStringList(chk.matchedActivities),
        missingActivities: toStringList(chk.missingActivities),
      };
    })
    .filter((c) => c && c.id);
}

function normalizeUnverifiedOrInapplicableList(rawList) {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .map((item) => {
      if (typeof item === "string") {
        return { id: "", label: item.trim(), reason: "" };
      }
      if (item && typeof item === "object") {
        return {
          id: toDisplayText(item.id),
          category: toDisplayText(item.category),
          maxWeight:
            item.maxWeight === undefined ? null : toFiniteNumber(item.maxWeight, null),
          reason: toDisplayText(item.reason, toDisplayText(item.evidence)),
        };
      }
      return null;
    })
    .filter(Boolean);
}

export function normalizeScoreRange(rawRange) {
  if (!rawRange || typeof rawRange !== "object") return null;
  const min = toNullableScore(rawRange.min);
  const max = toNullableScore(rawRange.max);
  if (min === null || max === null) return null;

  const safeMin = Math.min(min, max);
  const safeMax = Math.max(min, max);
  const isExact = Boolean(rawRange.isExact);
  const rawMin = toFiniteNumber(rawRange.rawMin, safeMin);
  const rawMax = toFiniteNumber(rawRange.rawMax, safeMax);

  return {
    min: safeMin,
    max: safeMax,
    rawMin: Math.min(rawMin, rawMax),
    rawMax: Math.max(rawMin, rawMax),
    displayText: toDisplayText(
      rawRange.displayText,
      isExact ? `${safeMin}` : `${safeMin}–${safeMax}`
    ),
    isExact,
    assessedPerformance: toNullableScore(rawRange.assessedPerformance) ?? safeMax,
    confirmedEarnedPoints: toFiniteNumber(rawRange.confirmedEarnedPoints, 0),
    applicableWeight: toFiniteNumber(rawRange.applicableWeight, 0),
    assessableWeight: toFiniteNumber(rawRange.assessableWeight, 0),
    unverifiedWeight: toFiniteNumber(rawRange.unverifiedWeight, 0),
  };
}

/**
 * Normalizes `analysis.atsCompatibility` (Parse Readiness Beta) safely.
 */
export function normalizeATSCompatibility(raw) {
  if (!raw || typeof raw !== "object") return null;

  const totals = raw.totals && typeof raw.totals === "object" ? raw.totals : {};
  const scoreRange = normalizeScoreRange(raw.scoreRange);

  return {
    version: toDisplayText(raw.version, "ats-compatibility-v1.2.0"),
    scoreType: toDisplayText(raw.scoreType, "Parse Readiness Score"),
    displayName: toDisplayText(raw.displayName, "Parse Readiness (Beta)"),
    isBetaHeuristic: raw.isBetaHeuristic !== false,
    heuristicDisclosure: toDisplayText(raw.heuristicDisclosure),
    methodologyNote: toDisplayText(
      raw.methodologyNote,
      "Beta internal deterministic rubric measuring PDF text extraction, links, and structure — not a guarantee of commercial ATS acceptance."
    ),
    coverageNote: toDisplayText(raw.coverageNote),
    score: toNullableScore(raw.score),
    scoreRange,
    assessmentStatus: toDisplayText(raw.assessmentStatus, "insufficient_evidence"),
    assessmentCoverage: toFiniteNumber(raw.assessmentCoverage, 0),
    rawCoverage: toFiniteNumber(raw.rawCoverage, 0),
    minCoverageThreshold: toFiniteNumber(raw.minCoverageThreshold, 75),
    criticalExtractionPassed: Boolean(raw.criticalExtractionPassed),
    totals: {
      maxPossibleWeight: toFiniteNumber(totals.maxPossibleWeight, 100),
      totalApplicableWeight: toFiniteNumber(totals.totalApplicableWeight, null),
      assessableApplicableWeight: toFiniteNumber(totals.assessableApplicableWeight, null),
      rawEarnedPoints: toFiniteNumber(totals.rawEarnedPoints, null),
      confirmedEarnedPoints: toFiniteNumber(
        totals.confirmedEarnedPoints,
        toFiniteNumber(totals.rawEarnedPoints, null)
      ),
      unverifiedWeight: toFiniteNumber(
        totals.unverifiedWeight,
        toFiniteNumber(totals.totalApplicableWeight, null) !== null &&
          toFiniteNumber(totals.assessableApplicableWeight, null) !== null
          ? Math.max(
              0,
              Math.round(
                (toFiniteNumber(totals.totalApplicableWeight, 0) -
                  toFiniteNumber(totals.assessableApplicableWeight, 0)) *
                  100
              ) / 100
            )
          : null
      ),
    },
    breakdown: normalizeBreakdownMap(raw.breakdown),
    checks: normalizeCriterionChecks(raw.checks),
    verifiedProperties: toStringList(raw.verifiedProperties),
    unverifiedProperties: toStringList(raw.unverifiedProperties),
    informationalWarnings: toStringList(raw.informationalWarnings),
    recommendations: toStringList(raw.recommendations),
    linkSummary:
      raw.linkSummary && typeof raw.linkSummary === "object"
        ? raw.linkSummary
        : null,
  };
}

/**
 * Normalizes `analysis.resumeQuality` safely.
 */
export function normalizeResumeQuality(raw) {
  if (!raw || typeof raw !== "object") return null;

  const totals = raw.totals && typeof raw.totals === "object" ? raw.totals : {};
  const cs = raw.careerStage && typeof raw.careerStage === "object" ? raw.careerStage : {};
  const gate =
    raw.meaningfulContentGate && typeof raw.meaningfulContentGate === "object"
      ? raw.meaningfulContentGate
      : {};
  const scoreRange = normalizeScoreRange(raw.scoreRange);

  return {
    version: toDisplayText(raw.version, "resume-quality-v1.1.0"),
    scoreType: toDisplayText(raw.scoreType, "Resume Quality Score"),
    displayName: toDisplayText(raw.displayName, "Resume Quality (Beta)"),
    isBetaHeuristic: raw.isBetaHeuristic !== false,
    heuristicDisclosure: toDisplayText(raw.heuristicDisclosure),
    methodologyNote: toDisplayText(
      raw.methodologyNote,
      "Internal role-independent content quality heuristic, not a recruiter rating or guarantee of employment."
    ),
    coverageNote: toDisplayText(raw.coverageNote),
    boundaryNotes: toStringList(raw.boundaryNotes),
    score: toNullableScore(raw.score),
    scoreRange,
    assessmentStatus: toDisplayText(raw.assessmentStatus, "insufficient_evidence"),
    assessmentCoverage: toFiniteNumber(raw.assessmentCoverage, 0),
    rawCoverage: toFiniteNumber(raw.rawCoverage, 0),
    minCoverageThreshold: toFiniteNumber(raw.minCoverageThreshold, 75),
    meaningfulContentGate: {
      passed: Boolean(gate.passed),
      reason: toDisplayText(gate.reason),
    },
    careerStage: {
      stage: toDisplayText(cs.stage, "uncertain"),
      confidence: toDisplayText(cs.confidence, "low"),
      reason: toDisplayText(cs.reason),
      uncertaintyReason: cs.uncertaintyReason ? toDisplayText(cs.uncertaintyReason) : null,
    },
    totals: {
      maxPossibleWeight: toFiniteNumber(totals.maxPossibleWeight, 100),
      applicableWeight: toFiniteNumber(totals.applicableWeight, null),
      assessableWeight: toFiniteNumber(totals.assessableWeight, null),
      rawEarnedPoints: toFiniteNumber(totals.rawEarnedPoints, null),
      confirmedEarnedPoints: toFiniteNumber(
        totals.confirmedEarnedPoints,
        toFiniteNumber(totals.rawEarnedPoints, null)
      ),
      unverifiedWeight: toFiniteNumber(
        totals.unverifiedWeight,
        toFiniteNumber(totals.applicableWeight, null) !== null &&
          toFiniteNumber(totals.assessableWeight, null) !== null
          ? Math.max(
              0,
              Math.round(
                (toFiniteNumber(totals.applicableWeight, 0) -
                  toFiniteNumber(totals.assessableWeight, 0)) *
                  100
              ) / 100
            )
          : null
      ),
    },
    breakdown: normalizeBreakdownMap(raw.breakdown),
    checks: normalizeCriterionChecks(raw.checks),
    unverifiedCriteria: normalizeUnverifiedOrInapplicableList(raw.unverifiedCriteria),
    inapplicableCriteria: normalizeUnverifiedOrInapplicableList(raw.inapplicableCriteria),
    limitations: toStringList(raw.limitations),
    informationalWarnings: toStringList(raw.informationalWarnings),
    recommendations: toStringList(raw.recommendations),
  };
}

/**
 * Normalizes `result.jobMatchAssessment` (job-match-v1.0.0) using exact backend field names
 * (`experienceSummary`, `eligibility`, `requirementEvidence`, etc.).
 */
export function normalizeJobMatchAssessment(raw) {
  if (!raw || typeof raw !== "object") return null;

  const totals = raw.totals && typeof raw.totals === "object" ? raw.totals : {};
  const expSum =
    raw.experienceSummary && typeof raw.experienceSummary === "object"
      ? raw.experienceSummary
      : {};
  const elig =
    raw.eligibility && typeof raw.eligibility === "object" ? raw.eligibility : {};

  const requirementEvidence = Array.isArray(raw.requirementEvidence)
    ? raw.requirementEvidence
        .map((req) => {
          if (!req || typeof req !== "object") return null;
          return {
            id: toDisplayText(req.id),
            category: toDisplayText(req.category),
            operator: toDisplayText(req.operator, "ALL"),
            minRequired: toFiniteNumber(req.minRequired, 1),
            priority: toDisplayText(req.priority, "required"),
            isMandatoryPrerequisite: Boolean(req.isMandatoryPrerequisite),
            maxWeight: toFiniteNumber(req.maxWeight, 0),
            earnedPoints: toFiniteNumber(req.earnedPoints, 0),
            scoreRatio:
              req.scoreRatio === undefined ? null : toFiniteNumber(req.scoreRatio, 0),
            status: toDisplayText(req.status, "Unverified"),
            rawRequirement: toDisplayText(req.rawRequirement),
            explanation: toDisplayText(req.explanation),
            items: Array.isArray(req.items)
              ? req.items
                  .map((it) =>
                    it && typeof it === "object"
                      ? {
                          skill: toDisplayText(it.skill),
                          evidenceTier: toDisplayText(it.evidenceTier, "missing"),
                          scoreRatio: toFiniteNumber(it.scoreRatio, 0),
                          snippet: toDisplayText(it.snippet, "Not found in resume evidence"),
                        }
                      : null
                  )
                  .filter(Boolean)
              : [],
          };
        })
        .filter(Boolean)
    : [];

  const scoreRange = normalizeScoreRange(raw.scoreRange);

  return {
    version: toDisplayText(raw.version, "job-match-v1.1.0"),
    scoreType: toDisplayText(raw.scoreType, "Job Match Score"),
    displayName: toDisplayText(raw.displayName, "Job Match Relevance (Beta)"),
    isBetaHeuristic: raw.isBetaHeuristic !== false,
    heuristicDisclosure: toDisplayText(raw.heuristicDisclosure),
    methodologyNote: toDisplayText(
      raw.methodologyNote,
      "Internal job-relevance heuristic independent of Parse Readiness and Resume Quality; not a hiring probability."
    ),
    coverageNote: toDisplayText(raw.coverageNote),
    score: toNullableScore(raw.score),
    scoreRange,
    assessmentStatus: toDisplayText(raw.assessmentStatus, "insufficient_evidence"),
    assessmentCoverage: toFiniteNumber(raw.assessmentCoverage, 0),
    rawCoverage: toFiniteNumber(raw.rawCoverage, 0),
    minCoverageThreshold: toFiniteNumber(raw.minCoverageThreshold, 75),
    isSparseJd: Boolean(raw.isSparseJd),
    totals: {
      maxPossibleWeight: toFiniteNumber(totals.maxPossibleWeight, 100),
      applicableWeight: toFiniteNumber(totals.applicableWeight, null),
      assessableWeight: toFiniteNumber(totals.assessableWeight, null),
      rawEarnedPoints: toFiniteNumber(totals.rawEarnedPoints, null),
      confirmedEarnedPoints: toFiniteNumber(
        totals.confirmedEarnedPoints,
        toFiniteNumber(totals.rawEarnedPoints, null)
      ),
      unverifiedWeight: toFiniteNumber(
        totals.unverifiedWeight,
        toFiniteNumber(totals.applicableWeight, null) !== null &&
          toFiniteNumber(totals.assessableWeight, null) !== null
          ? Math.max(
              0,
              Math.round(
                (toFiniteNumber(totals.applicableWeight, 0) -
                  toFiniteNumber(totals.assessableWeight, 0)) *
                  100
              ) / 100
            )
          : null
      ),
    },
    breakdown: normalizeBreakdownMap(raw.breakdown),
    criteria: normalizeCriterionChecks(raw.criteria),
    requiredSkillsSummary:
      raw.requiredSkillsSummary && typeof raw.requiredSkillsSummary === "object"
        ? {
            totalRequiredGroups: toFiniteNumber(raw.requiredSkillsSummary.totalRequiredGroups, 0),
            groupsWithDetectedEvidence: toFiniteNumber(raw.requiredSkillsSummary.groupsWithDetectedEvidence, 0),
            fullySatisfiedGroups: toFiniteNumber(raw.requiredSkillsSummary.fullySatisfiedGroups, 0),
            partiallySatisfiedGroups: toFiniteNumber(raw.requiredSkillsSummary.partiallySatisfiedGroups, 0),
            practicalEvidenceGroups: toFiniteNumber(raw.requiredSkillsSummary.practicalEvidenceGroups, 0),
            declarationOnlyGroups: toFiniteNumber(raw.requiredSkillsSummary.declarationOnlyGroups, 0),
            missingGroups: toFiniteNumber(raw.requiredSkillsSummary.missingGroups, 0),
            unverifiedGroups: toFiniteNumber(raw.requiredSkillsSummary.unverifiedGroups, 0),
            weightedScorePercent: toNullableScore(raw.requiredSkillsSummary.weightedScorePercent),
          }
        : null,
    requirementEvidence,
    unverifiedRequirements: normalizeUnverifiedOrInapplicableList(raw.unverifiedRequirements),
    inapplicableCategories: normalizeUnverifiedOrInapplicableList(raw.inapplicableCategories),
    experienceSummary: {
      totalProfessionalMonths: toFiniteNumber(expSum.totalProfessionalMonths, 0),
      relevantProfessionalMonths: toFiniteNumber(expSum.relevantProfessionalMonths, 0),
      relevantProfessionalMaxMonths: toFiniteNumber(
        expSum.relevantProfessionalMaxMonths,
        0
      ),
      internshipMonths: toFiniteNumber(expSum.internshipMonths, 0),
      freelanceMonths: toFiniteNumber(expSum.freelanceMonths, 0),
      researchMonths: toFiniteNumber(expSum.researchMonths, 0),
      projectMonths: toFiniteNumber(expSum.projectMonths, 0),
      hasMissingRelevantDates: Boolean(expSum.hasMissingRelevantDates),
      hasYearOnlyRelevantDates: Boolean(expSum.hasYearOnlyRelevantDates),
      relevantEntryCount: toFiniteNumber(expSum.relevantEntryCount, 0),
      unrelatedEntryCount: toFiniteNumber(expSum.unrelatedEntryCount, 0),
    },
    eligibility: {
      status: toDisplayText(elig.status, "Not specified"),
      disclosure: toDisplayText(
        elig.disclosure,
        "Evaluated solely from supplied documents; candidate-reported claims are not independently verified."
      ),
      checks: Array.isArray(elig.checks)
        ? elig.checks
            .map((c) =>
              c && typeof c === "object"
                ? {
                    id: toDisplayText(c.id),
                    label: toDisplayText(c.label),
                    status: toDisplayText(c.status, "insufficient_evidence"),
                    detail: toDisplayText(c.detail),
                  }
                : null
            )
            .filter(Boolean)
        : [],
      mismatchReasons: toStringList(elig.mismatchReasons),
      insufficientReasons: toStringList(elig.insufficientReasons),
    },
    limitations: toStringList(raw.limitations),
    recommendations: toStringList(raw.recommendations),
  };
}

/**
 * Normalizes full deterministic `POST /api/resume/analyze` response payload safely.
 */
export function normalizeResumeAnalysisResponse(raw) {
  if (!raw || typeof raw !== "object") return null;

  const atsCompatibility = normalizeATSCompatibility(raw.atsCompatibility);
  const resumeQuality = normalizeResumeQuality(raw.resumeQuality);

  return {
    atsCompatibility,
    resumeQuality,
    isUnavailable: !atsCompatibility && !resumeQuality,
    profileTrack: toDisplayText(raw.profileTrack, "general"),
    structuredFacts:
      raw.structuredFacts && typeof raw.structuredFacts === "object"
        ? raw.structuredFacts
        : null,
    structuredFactsToken: raw.structuredFactsToken
      ? toDisplayText(raw.structuredFactsToken)
      : null,
    skills: toStringList(raw.skills),
    resumeContext: toDisplayText(raw.resumeContext),
  };
}

/**
 * Normalizes full deterministic `POST /api/job-match/match` response payload safely.
 */
export function normalizeJobMatchResponse(raw) {
  if (!raw || typeof raw !== "object") return null;

  const jobMatchAssessment = normalizeJobMatchAssessment(raw.jobMatchAssessment);

  return {
    jobMatchAssessment,
    isLegacyOnly: !jobMatchAssessment,
    structuredFacts:
      raw.structuredFacts && typeof raw.structuredFacts === "object"
        ? raw.structuredFacts
        : null,
    structuredFactsToken: raw.structuredFactsToken
      ? toDisplayText(raw.structuredFactsToken)
      : null,
    // Legacy & feedback context fields
    matchScore: toNullableScore(raw.matchScore),
    matchedSkills: toStringList(raw.matchedSkills),
    missingSkills: toStringList(raw.missingSkills),
    matchedSkillEvidence: normalizeSkillEvidenceList(raw.matchedSkillEvidence),
    missingSkillEvidence: normalizeSkillEvidenceList(raw.missingSkillEvidence),
    requiredSkills: toStringList(raw.requiredSkills),
    preferredSkills: toStringList(raw.preferredSkills),
    matchedPreferredSkills: toStringList(raw.matchedPreferredSkills),
    missingPreferredSkills: toStringList(raw.missingPreferredSkills),
    missingTechnicalSkills: toStringList(raw.missingTechnicalSkills),
    missingSoftSkills: toStringList(raw.missingSoftSkills),
    breakdown:
      raw.breakdown && typeof raw.breakdown === "object" ? raw.breakdown : null,
    resumeContext: toDisplayText(raw.resumeContext),
  };
}

/**
 * Persists minimal, PII-free assessment metrics under versioned storage key
 * without ever writing full resume text or evidence snippets to localStorage.
 */
export function saveVersionedAssessmentSummary(userId, normalizedAnalysis) {
  if (!normalizedAnalysis || typeof localStorage === "undefined") return;
  const suffix = userId ? `_${userId}` : "";
  const key = `${ASSESSMENT_STORAGE_PREFIX}${suffix}`;

  const summary = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    atsCompatibility: normalizedAnalysis.atsCompatibility
      ? {
          version: normalizedAnalysis.atsCompatibility.version,
          score: normalizedAnalysis.atsCompatibility.score,
          scoreRange: normalizedAnalysis.atsCompatibility.scoreRange || null,
          assessmentStatus: normalizedAnalysis.atsCompatibility.assessmentStatus,
          assessmentCoverage:
            normalizedAnalysis.atsCompatibility.assessmentCoverage,
        }
      : null,
    resumeQuality: normalizedAnalysis.resumeQuality
      ? {
          version: normalizedAnalysis.resumeQuality.version,
          score: normalizedAnalysis.resumeQuality.score,
          scoreRange: normalizedAnalysis.resumeQuality.scoreRange || null,
          assessmentStatus: normalizedAnalysis.resumeQuality.assessmentStatus,
          assessmentCoverage: normalizedAnalysis.resumeQuality.assessmentCoverage,
          careerStage: normalizedAnalysis.resumeQuality.careerStage?.stage || null,
        }
      : null,
  };

  try {
    localStorage.setItem(key, JSON.stringify(summary));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function readVersionedAssessmentSummary(userId) {
  if (typeof localStorage === "undefined") return null;
  const suffix = userId ? `_${userId}` : "";
  const key = `${ASSESSMENT_STORAGE_PREFIX}${suffix}`;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && parsed.schemaVersion === 1
      ? parsed
      : null;
  } catch {
    return null;
  }
}

/**
 * Extracts concise top priority improvement suggestions from failed / partial criteria
 * or general recommendations without cluttering the initial card view.
 */
export function extractPriorityImprovements(assessment, limit = 3) {
  if (!assessment || typeof assessment !== "object") return [];
  const candidates = [];
  const seen = new Set();

  for (const chk of assessment.checks || []) {
    if (
      chk.recommendation &&
      (chk.status === "Failed" || chk.status === "Partially passed" || chk.status === "Missing from resume evidence")
    ) {
      const text = toDisplayText(chk.recommendation);
      if (text && !seen.has(text)) {
        seen.add(text);
        candidates.push({
          id: chk.id,
          label: getCriterionLabel(chk.id, chk.label),
          text,
        });
      }
    }
  }

  for (const rec of assessment.recommendations || []) {
    const text = toDisplayText(rec);
    if (text && !seen.has(text)) {
      seen.add(text);
      candidates.push({ id: `rec-${candidates.length}`, label: "General", text });
    }
  }

  return candidates.slice(0, limit);
}

/**
 * Resolves independent Dashboard score presentation from versioned assessment storage.
 * Never silently converts older normalized scores (without scoreRange) into exact scores.
 */
export function getDashboardScoreDisplay({ summary } = {}) {
  const formatSummaryItem = (item) => {
    if (!item || typeof item !== "object") return null;
    const score = toNullableScore(item.score);
    const range = normalizeScoreRange(item.scoreRange);
    if (score === null && !range) return null;

    if (range) {
      return {
        score,
        scoreRange: range,
        displayText: range.displayText,
        isExact: range.isExact,
        coverage: toFiniteNumber(item.assessmentCoverage, null),
        hasRangeMetadata: true,
      };
    }

    // Cached v1 score without range metadata — preserve explicit non-exact label
    return {
      score,
      scoreRange: null,
      displayText: `${score}*`,
      isExact: false,
      coverage: toFiniteNumber(item.assessmentCoverage, null),
      hasRangeMetadata: false,
    };
  };

  const atsItem = formatSummaryItem(summary?.atsCompatibility);
  const qualityItem = formatSummaryItem(summary?.resumeQuality);

  if (atsItem || qualityItem) {
    return {
      mode: "v1",
      atsScore: atsItem?.score ?? null,
      qualityScore: qualityItem?.score ?? null,
      atsDisplay: atsItem?.displayText ?? "—",
      qualityDisplay: qualityItem?.displayText ?? "—",
      atsRange: atsItem?.scoreRange || null,
      qualityRange: qualityItem?.scoreRange || null,
      hasLegacyUnrangedV1: Boolean(
        (atsItem && !atsItem.hasRangeMetadata) ||
          (qualityItem && !qualityItem.hasRangeMetadata)
      ),
    };
  }

  return {
    mode: "empty",
    atsScore: null,
    qualityScore: null,
    atsDisplay: "—",
    qualityDisplay: "—",
    atsRange: null,
    qualityRange: null,
    hasLegacyUnrangedV1: false,
  };
}
