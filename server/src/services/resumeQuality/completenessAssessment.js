const {
  CATEGORY_META,
  CRITERIA_WEIGHTS,
  STATUS,
  CAREER_STAGE,
  createQualityCheck,
} = require("./resumeQualityConfig");

/**
 * Evaluates Completeness and Organization (10 points).
 * Focuses on populated vs empty section stubs and logical grouping of content
 * without duplicating ATS Compatibility PDF/heading/contact deductions or penalizing page count.
 */
const assessCompletenessAndOrganization = (parsedResume) => {
  const { parsedSections, sections, careerStage } = parsedResume;
  const foundSections = parsedSections.foundSections || [];
  const sectionBlocks = parsedSections.sectionBlocks || {};

  const populatedSections = foundSections.filter(
    (key) => (sectionBlocks[key] || []).length >= 1
  );
  const emptyStubSections = foundSections.filter(
    (key) => (sectionBlocks[key] || []).length === 0
  );

  // Core practical/profile section areas without penalizing absent optional sections
  const hasPracticalSection =
    (sections.experience?.lines?.length || 0) > 0 ||
    (sections.projects?.lines?.length || 0) > 0;
  const hasSkillsOrSummary =
    (sections.skills?.lines?.length || 0) > 0 ||
    (sections.summary?.lines?.length || 0) > 0;
  const hasEducationOrCreds =
    (sections.education?.lines?.length || 0) > 0 ||
    (sections.certifications?.lines?.length || 0) > 0;

  let coreAreasPopulated = 0;
  if (hasPracticalSection) coreAreasPopulated += 1;
  if (hasSkillsOrSummary) coreAreasPopulated += 1;
  if (hasEducationOrCreds || careerStage.stage === CAREER_STAGE.EXPERIENCED) {
    coreAreasPopulated += 1;
  }

  // 1. org_populated_sections (5 pts)
  let popPoints = 0;
  let popStatus = STATUS.FAILED;
  if (
    coreAreasPopulated >= 3 &&
    populatedSections.length >= 2 &&
    emptyStubSections.length === 0
  ) {
    popPoints = 5;
    popStatus = STATUS.PASSED;
  } else if (populatedSections.length >= 2 && emptyStubSections.length <= 1) {
    popPoints = 3;
    popStatus = STATUS.PARTIALLY_PASSED;
  }

  const popCheck = createQualityCheck({
    id: "org_populated_sections",
    category: CATEGORY_META.COMPLETENESS_ORG.id,
    maxWeight: CRITERIA_WEIGHTS.org_populated_sections,
    earnedPoints: popPoints,
    status: popStatus,
    evidence: `${populatedSections.length} substantively populated section(s), ${emptyStubSections.length} empty heading stub(s).`,
    explanation:
      "Evaluates whether present resume sections contain substantive entries without penalizing missing optional sections or page count.",
    recommendation:
      popStatus === STATUS.PASSED
        ? null
        : emptyStubSections.length > 0
        ? `Populate or remove empty section headings (${emptyStubSections.join(", ")}).`
        : "Organize content across core sections covering practical experience/projects, skills, and qualifications.",
  });

  // 2. org_logical_grouping (5 pts)
  const headerLinesCount = (sections.header?.lines || []).length;
  const bodyLinesCount = Object.entries(sectionBlocks)
    .filter(([k]) => k !== "header")
    .reduce((sum, [, lines]) => sum + lines.length, 0);

  // Header normally contains 1–5 lines (name, title, contact). Excess lines trapped in header indicate missing structure.
  const excessHeaderLines = Math.max(0, headerLinesCount - 6);
  const totalNonContactLines = bodyLinesCount + excessHeaderLines;
  const structuredRatio =
    totalNonContactLines > 0 ? bodyLinesCount / totalNonContactLines : 0;

  let groupPoints = 0;
  let groupStatus = STATUS.FAILED;
  if (bodyLinesCount >= 4 && structuredRatio >= 0.85) {
    groupPoints = 5;
    groupStatus = STATUS.PASSED;
  } else if (bodyLinesCount >= 2 && structuredRatio >= 0.5) {
    groupPoints = 3;
    groupStatus = STATUS.PARTIALLY_PASSED;
  }

  const groupCheck = createQualityCheck({
    id: "org_logical_grouping",
    category: CATEGORY_META.COMPLETENESS_ORG.id,
    maxWeight: CRITERIA_WEIGHTS.org_logical_grouping,
    earnedPoints: groupPoints,
    status: groupStatus,
    evidence: `${Math.round(structuredRatio * 100)}% of non-header body content is cleanly grouped inside recognized resume sections.`,
    explanation:
      "Evaluates whether career content is logically grouped into sections rather than left as unstructured introductory text.",
    recommendation:
      groupStatus === STATUS.PASSED
        ? null
        : "Group unsectioned descriptions under clear headings (e.g. Summary, Experience, Projects, Skills, Education).",
  });

  return [popCheck, groupCheck];
};

module.exports = {
  assessCompletenessAndOrganization,
};
