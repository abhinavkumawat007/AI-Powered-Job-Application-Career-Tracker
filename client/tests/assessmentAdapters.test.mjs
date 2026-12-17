import test from "node:test";
import assert from "node:assert/strict";

import {
  toNullableScore,
  toFiniteNumber,
  getBrowserTimezone,
  normalizeATSCompatibility,
  normalizeResumeQuality,
  normalizeJobMatchAssessment,
  normalizeScoreRange,
  normalizeResumeAnalysisResponse,
  normalizeJobMatchResponse,
  saveVersionedAssessmentSummary,
  readVersionedAssessmentSummary,
  getCriterionLabel,
  extractPriorityImprovements,
  getDashboardScoreDisplay,
} from "../src/lib/assessmentAdapters.js";

test("Numeric helpers preserve legitimate 0 and preserve null (never coerce null -> 0)", () => {
  assert.equal(toNullableScore(0), 0);
  assert.equal(toNullableScore("0"), 0);
  assert.equal(toNullableScore(null), null);
  assert.equal(toNullableScore(undefined), null);
  assert.equal(toNullableScore(""), null);
  assert.equal(toNullableScore(Number.NaN), null);
  assert.equal(toNullableScore(100), 100);
  assert.equal(toFiniteNumber(0, 5), 0);
});

test("Normalizers handle null scores, malformed objects, missing optional fields, and exact experienceSummary", () => {
  assert.equal(normalizeATSCompatibility(null), null);
  assert.equal(normalizeResumeQuality("bad"), null);
  assert.equal(normalizeJobMatchAssessment(undefined), null);

  const atsInsufficient = normalizeATSCompatibility({
    version: "ats-compatibility-v1.0.0",
    score: null,
    assessmentStatus: "unreadable",
    assessmentCoverage: 15,
    rawCoverage: 15,
    criticalExtractionPassed: false,
    totals: { maxPossibleWeight: 100, totalApplicableWeight: 100, assessableApplicableWeight: 15, rawEarnedPoints: 0 },
    breakdown: { text_extraction: { category: "text_extraction", label: "Text", maxWeight: 25, applicableWeight: 25, assessableWeight: 8, earnedPoints: 0, normalizedScore: 0 } },
    checks: null,
  });
  assert.equal(atsInsufficient.score, null);
  assert.equal(atsInsufficient.assessmentStatus, "unreadable");
  assert.equal(atsInsufficient.breakdown[0].normalizedScore, 0);

  const zeroMatch = normalizeJobMatchAssessment({
    score: 0,
    assessmentStatus: "completed",
    assessmentCoverage: 100,
    rawCoverage: 100,
    experienceSummary: {
      totalProfessionalMonths: 60,
      relevantProfessionalMonths: 0,
      internshipMonths: 3,
      freelanceMonths: 0,
      researchMonths: 0,
      projectMonths: 6,
      hasMissingRelevantDates: false,
      hasYearOnlyRelevantDates: false,
    },
    eligibility: {
      status: "Does not meet stated requirements",
      checks: [{ id: "elig_1", label: "3+ yrs", status: "mismatch", detail: { reason: "0 < 36m" } }],
    },
    requirementEvidence: [
      {
        id: "req_java_or_python",
        operator: "ANY_OF",
        minRequired: 1,
        priority: "required",
        status: "Missing from resume evidence",
        maxWeight: 40,
        earnedPoints: 0,
        items: [{ skill: "Java", evidenceTier: "missing", scoreRatio: 0, snippet: null }],
      },
    ],
  });

  assert.equal(zeroMatch.score, 0, "Legitimate 0 score must remain 0");
  assert.equal(zeroMatch.experienceSummary.totalProfessionalMonths, 60);
  assert.equal(zeroMatch.experienceSummary.relevantProfessionalMonths, 0);
  assert.equal(zeroMatch.eligibility.checks[0].detail, "0 < 36m");
  assert.equal(zeroMatch.requirementEvidence[0].items[0].snippet, "Not found in resume evidence");
});

test("Legacy-only response sets isLegacyOnly without fabricating new scores or mutating legacy atsScore semantics", () => {
  const legacyResume = normalizeResumeAnalysisResponse({
    atsScore: 72,
    scoreType: "ATS Readiness Score",
    skills: ["React", { name: "Node.js" }],
  });

  assert.equal(legacyResume.isLegacyOnly, true);
  assert.equal(legacyResume.atsCompatibility, null);
  assert.equal(legacyResume.resumeQuality, null);
  assert.equal(legacyResume.legacyAtsScore, 72);
  assert.deepEqual(legacyResume.skills, ["React", "Node.js"]);

  const legacyJob = normalizeJobMatchResponse({ matchScore: 64 });
  assert.equal(legacyJob.isLegacyOnly, true);
  assert.equal(legacyJob.jobMatchAssessment, null);
  assert.equal(legacyJob.matchScore, 64);
});

test("getBrowserTimezone returns valid IANA zone or UTC and versioned storage excludes PII", () => {
  const tz = getBrowserTimezone();
  assert.equal(typeof tz, "string");
  assert.ok(tz.length > 0);

  // Mock minimal localStorage cleanly
  const store = new Map();
  globalThis.localStorage = {
    setItem: (k, v) => store.set(k, v),
    getItem: (k) => store.get(k) ?? null,
  };

  const fullNormalized = normalizeResumeAnalysisResponse({
    atsCompatibility: { score: 95, assessmentStatus: "completed", assessmentCoverage: 92, version: "ats-compatibility-v1.0.0" },
    resumeQuality: { score: 88, assessmentStatus: "completed", assessmentCoverage: 96, careerStage: { stage: "early_career" }, version: "resume-quality-v1.0.0" },
    resumeContext: "Aarav Sharma aarav@example.com +91 9876543210",
  });

  saveVersionedAssessmentSummary("u1", fullNormalized);
  const saved = readVersionedAssessmentSummary("u1");
  assert.equal(saved.schemaVersion, 1);
  assert.equal(saved.atsCompatibility.score, 95);
  assert.equal(saved.resumeQuality.careerStage, "early_career");
  assert.equal(JSON.stringify(saved).includes("aarav@example.com"), false);

  delete globalThis.localStorage;
});

test("Phase 1.2.8: maps human-readable criterion labels, priority improvements & independent Dashboard display", () => {
  assert.equal(getCriterionLabel("cnt_phone"), "Phone Number Parsing");
  assert.equal(getCriterionLabel("edu_certifications_training"), "Certifications & Training (Optional)");
  assert.equal(getCriterionLabel("custom_criterion_id"), "Custom Criterion Id");

  const priorities = extractPriorityImprovements({
    checks: [
      { id: "cnt_profile_links", status: "Partially passed", recommendation: "Add LinkedIn URL." },
      { id: "cnt_phone", status: "Passed", recommendation: "Should not appear." },
      { id: "ach_concrete_outcomes", status: "Failed", recommendation: "Add tested outcomes." },
    ],
    recommendations: ["Fallback general tip"],
  });
  assert.equal(priorities.length, 3);
  assert.equal(priorities[0].label, "Profile & Portfolio Links");
  assert.equal(priorities[1].label, "Concrete Outcomes & Deliverables");

  const v1Dash = getDashboardScoreDisplay({
    summary: {
      schemaVersion: 1,
      atsCompatibility: { score: 98 },
      resumeQuality: { score: 90 },
    },
    legacyScore: 76,
  });
  assert.equal(v1Dash.mode, "v1");
  assert.equal(v1Dash.atsScore, 98);
  assert.equal(v1Dash.qualityScore, 90);

  const legacyDash = getDashboardScoreDisplay({ summary: null, legacyScore: 76 });
  assert.equal(legacyDash.mode, "legacy");
  assert.equal(legacyDash.legacyScore, 76);

  const emptyDash = getDashboardScoreDisplay({ summary: null, legacyScore: 0 });
  assert.equal(emptyDash.mode, "empty");
});

test("Phase 1.2.8A: normalizes exact vs non-exact score ranges across all assessments and prevents silent conversion of legacy scores", () => {
  const nonExact = normalizeScoreRange({
    min: 92,
    max: 100,
    rawMin: 92,
    rawMax: 100,
    displayText: "92–100",
    isExact: false,
    assessedPerformance: 100,
    confirmedEarnedPoints: 92,
    applicableWeight: 100,
    assessableWeight: 92,
    unverifiedWeight: 8,
  });
  assert.equal(nonExact.isExact, false);
  assert.equal(nonExact.displayText, "92–100");
  assert.equal(nonExact.unverifiedWeight, 8);

  const nearEqual = normalizeScoreRange({
    min: 99,
    max: 100,
    rawMin: 99.6,
    rawMax: 100,
    displayText: "99.6–100",
    isExact: false,
    assessedPerformance: 100,
    confirmedEarnedPoints: 99.6,
    applicableWeight: 100,
    assessableWeight: 99.6,
    unverifiedWeight: 0.4,
  });
  assert.equal(nearEqual.isExact, false);
  assert.equal(nearEqual.displayText, "99.6–100");

  const atsNorm = normalizeATSCompatibility({
    score: 100,
    scoreRange: nonExact,
    assessmentStatus: "completed",
    assessmentCoverage: 92,
    criticalExtractionPassed: true,
    totals: { maxPossibleWeight: 100, totalApplicableWeight: 100, assessableApplicableWeight: 92, rawEarnedPoints: 92, unverifiedWeight: 8 },
  });
  assert.equal(atsNorm.displayName, "Parse Readiness (Beta)");
  assert.equal(atsNorm.scoreRange.displayText, "92–100");

  const rqNorm = normalizeResumeQuality({
    score: 90,
    scoreRange: { min: 86, max: 90, isExact: false, displayText: "86–90", assessedPerformance: 90, confirmedEarnedPoints: 86, applicableWeight: 100, assessableWeight: 96, unverifiedWeight: 4 },
    assessmentStatus: "completed",
    assessmentCoverage: 96,
  });
  assert.equal(rqNorm.scoreRange.displayText, "86–90");

  const jmNorm = normalizeJobMatchAssessment({
    score: 85,
    scoreRange: { min: 85, max: 85, isExact: true, displayText: "85", assessedPerformance: 85, confirmedEarnedPoints: 85, applicableWeight: 100, assessableWeight: 100, unverifiedWeight: 0 },
    assessmentStatus: "completed",
    assessmentCoverage: 100,
  });
  assert.equal(jmNorm.scoreRange.isExact, true);
  assert.equal(jmNorm.scoreRange.displayText, "85");

  // Legacy v1 cached summary without scoreRange must NOT silently become an exact single score
  const unrangedV1Dash = getDashboardScoreDisplay({
    summary: { schemaVersion: 1, atsCompatibility: { score: 100, assessmentCoverage: 92 }, resumeQuality: { score: 88 } },
    legacyScore: 76,
  });
  assert.equal(unrangedV1Dash.mode, "v1");
  assert.equal(unrangedV1Dash.hasLegacyUnrangedV1, true);
  assert.equal(unrangedV1Dash.atsDisplay, "100*");
  assert.equal(unrangedV1Dash.atsRange, null);

  // Ranged v1 summary preserves range strings without averaging
  const rangedV1Dash = getDashboardScoreDisplay({
    summary: { schemaVersion: 1, atsCompatibility: { score: 100, scoreRange: nonExact }, resumeQuality: { score: 90, scoreRange: { min: 86, max: 90, isExact: false, displayText: "86–90", assessedPerformance: 90, confirmedEarnedPoints: 86, applicableWeight: 100, assessableWeight: 96, unverifiedWeight: 4 } } },
    legacyScore: 76,
  });
  assert.equal(rangedV1Dash.hasLegacyUnrangedV1, false);
  assert.equal(rangedV1Dash.atsDisplay, "92–100");
  assert.equal(rangedV1Dash.qualityDisplay, "86–90");
});
