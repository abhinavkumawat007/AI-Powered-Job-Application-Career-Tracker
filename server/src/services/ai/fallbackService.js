const {
  classifyResumeSkillEvidenceBuckets,
  selectComplementarySkillsForResume,
  groundResumeFeedback,
} = require("../../utils/aiGroundingUtils");

const createFallbackAnalysis = ({
  missingTechnicalSkills = [],
  missingSoftSkills = [],
  missingPreferredSkills = [],
} = {}) => {
  const recommendations = [];

  if (missingTechnicalSkills.includes("Node.js")) {
    recommendations.push(
      "Build a backend project using Node.js to demonstrate server-side development."
    );
  }

  if (missingTechnicalSkills.includes("Express.js")) {
    recommendations.push(
      "Use Express.js in a full-stack project to demonstrate backend API development."
    );
  }

  if (missingTechnicalSkills.includes("REST APIs")) {
    recommendations.push(
      "Build and document REST APIs and integrate them with a frontend project."
    );
  }

  if (missingTechnicalSkills.includes("Docker")) {
    recommendations.push(
      "Learn Docker fundamentals and containerize one of your existing applications."
    );
  }

  if (missingTechnicalSkills.includes("Problem Solving")) {
    recommendations.push(
      "Add concrete problem-solving achievements or DSA examples to your resume."
    );
  }

  if (missingSoftSkills.includes("Communication Skills")) {
    recommendations.push(
      "Highlight teamwork, presentations, collaboration, or communication experience."
    );
  }

  if (missingPreferredSkills.includes("AWS")) {
    recommendations.push("Add a cloud deployment project using AWS.");
  }

  if (missingPreferredSkills.includes("TypeScript")) {
    recommendations.push("Use TypeScript in a React or Node.js project.");
  }

  if (recommendations.length === 0) {
    recommendations.push(
      "Continue strengthening the skills already relevant to this role and add measurable project outcomes."
    );
  }

  const keywordGaps = [
    ...missingTechnicalSkills,
    ...missingSoftSkills,
    ...missingPreferredSkills,
  ];

  return {
    summary:
      "Deterministic fallback summary: AI feedback was temporarily unavailable, so this overview reflects skill matching against the job description. Strengthening the missing areas can improve alignment.",
    keywordGaps: keywordGaps.slice(0, 5),
    recommendations: recommendations.slice(0, 5),
  };
};

const createResumeFallbackFeedback = ({
  atsCompatibility = null,
  resumeQuality = null,
  detectedSkills = [],
  isFresherProfile = false,
  resumeText = "",
  skillEvidence = null,
  targetRole = "",
} = {}) => {
  const strengths = [];
  const weaknesses = [];
  const suggestions = [];

  const atsChecks = Array.isArray(atsCompatibility?.checks)
    ? Object.fromEntries(atsCompatibility.checks.map((c) => [c.id, c]))
    : {};
  const rqChecks = Array.isArray(resumeQuality?.checks)
    ? Object.fromEntries(resumeQuality.checks.map((c) => [c.id, c]))
    : {};

  const resolvedEvidence =
    skillEvidence ||
    (resumeText ? classifyResumeSkillEvidenceBuckets(resumeText) : null);
  const demonstratedSkills = resolvedEvidence?.demonstratedNames || [];
  const listedOnlySkills = resolvedEvidence?.listOnlyNames || [];
  const learningSkills = resolvedEvidence?.learningNames || [];

  const hasEmail = atsChecks.cnt_email?.status === "Passed";
  const hasPhone = atsChecks.cnt_phone?.status === "Passed";
  const hasLinks =
    atsChecks.cnt_profile_links?.status === "Passed" ||
    Boolean(atsCompatibility?.linkSummary?.hasLinkedInProfile) ||
    Boolean(atsCompatibility?.linkSummary?.hasGitHubProfile);

  if (hasEmail && (hasPhone || hasLinks)) {
    strengths.push(
      "Contact details (email, phone, or profile links) are clearly included."
    );
  } else if (atsCompatibility) {
    weaknesses.push(
      "Contact information could be clearer (verify email, phone, and clickable profile links)."
    );
    suggestions.push(
      "Include your existing valid email address, phone number, and complete LinkedIn/GitHub URLs cleanly in the header."
    );
  }

  // Rule 1: Never call listed-only or still-learning skills "proficient" or "demonstrated"
  if (demonstratedSkills.length > 0) {
    strengths.push(
      `Applies ${demonstratedSkills.length} technical skill(s) inside project or role descriptions (${demonstratedSkills.slice(0, 5).join(", ")}).`
    );
  } else if (listedOnlySkills.length > 0) {
    strengths.push(
      `Lists ${listedOnlySkills.length} technical skill(s) in the Skills inventory (${listedOnlySkills.slice(0, 5).join(", ")}), though practical project evidence is limited.`
    );
  } else if (!resolvedEvidence && detectedSkills.length >= 6) {
    strengths.push(
      `Lists ${detectedSkills.length} recognized technical skills (${detectedSkills.slice(0, 5).join(", ")}).`
    );
  }

  if (listedOnlySkills.length > 0 || learningSkills.length > 0) {
    weaknesses.push(
      "Several listed skills lack concrete implementation context inside project descriptions."
    );
    suggestions.push(
      "For existing projects where you already used any listed skill, describe the specific implementation method inside that project's bullets."
    );
  }

  if (rqChecks.exp_responsibilities?.status === "Passed") {
    strengths.push(
      isFresherProfile
        ? "Existing project bullets include clear technical actions and implementation details."
        : "Existing project and role bullets include clear technical actions and implementation details."
    );
  } else {
    weaknesses.push(
      isFresherProfile
        ? "Existing project bullets could better connect actions, methods, and reasons or outcomes."
        : "Existing project or role bullets could better connect actions, methods, and reasons or outcomes."
    );
    suggestions.push(
      "Rewrite existing bullets into complete sentences stating the action, technical method, and the reason, trade-off, or measured outcome."
    );
  }

  if (rqChecks.edu_academic_clarity?.status === "Passed") {
    strengths.push("Education credentials and academic timeline are clearly stated.");
  } else if (rqChecks.edu_academic_clarity?.status === "Failed") {
    weaknesses.push("Education details or graduation timeline could be clearer.");
    suggestions.push(
      "Format your existing degree, institution, and completion or expected graduation year clearly."
    );
  }

  // Rule 2 & Rule 3: For freshers, never suggest adding an internship section and only refine existing work descriptions
  if (isFresherProfile && rqChecks.ach_concrete_outcomes?.status !== "Passed") {
    suggestions.push(
      "Refine the wording of your existing academic or personal projects to clarify the concrete problem solved and verified deliverables."
    );
  }

  if (strengths.length === 0) {
    strengths.push(
      "Text was successfully extracted from the PDF, making existing sections readable by text-based parsers."
    );
  }

  if (weaknesses.length === 0) {
    weaknesses.push(
      "AI qualitative review was unavailable; review bullet clarity and role alignment manually."
    );
  }

  const parseRange = atsCompatibility?.scoreRange?.displayText;
  const qualRange = resumeQuality?.scoreRange?.displayText;
  const scoreNote =
    parseRange || qualRange
      ? `Deterministic heuristic ranges — Parse Readiness: ${parseRange ?? "Unavailable"}/100, Resume Quality: ${qualRange ?? "Unavailable"}/100.`
      : "Deterministic checks were evaluated without cloud AI commentary.";

  // Rule 4: At most 3 complementary skills relevant to existing projects and target role
  const missingSkills = resumeText
    ? selectComplementarySkillsForResume({
        resumeText,
        targetRole,
        skillEvidence: resolvedEvidence,
      })
    : [];

  const draft = {
    summary: `Deterministic fallback feedback: ${scoreNote} Cloud AI commentary was unavailable, so these points reflect deterministic checks only.`,
    strengths: strengths.slice(0, 5),
    weaknesses: weaknesses.slice(0, 5),
    missingSkills: missingSkills.slice(0, 3),
    suggestions: suggestions.slice(0, 6),
  };

  if (!resumeText) return draft;

  const grounded = groundResumeFeedback(draft, resumeText, null, {
    profileTrack: isFresherProfile ? "fresher" : "general",
    targetRole,
    skillEvidence: resolvedEvidence,
  });

  return {
    summary: grounded.summary,
    strengths: grounded.strengths.slice(0, 5),
    weaknesses: grounded.weaknesses.slice(0, 5),
    missingSkills: grounded.missingSkills.slice(0, 3),
    suggestions: grounded.suggestions.slice(0, 6),
  };
};

module.exports = {
  createFallbackAnalysis,
  createResumeFallbackFeedback,
};
