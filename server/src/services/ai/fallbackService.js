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
  atsScore = 0,
  atsBreakdown = {},
  detectedSkills = [],
  isFresherProfile = false,
} = {}) => {
  const strengths = [];
  const weaknesses = [];
  const suggestions = [];

  if (atsBreakdown.contactInformation >= 7) {
    strengths.push(
      "Contact details (email, phone, or profile links) are clearly included."
    );
  } else {
    weaknesses.push(
      "Contact information is incomplete (verify email, phone, GitHub, and LinkedIn links)."
    );
    suggestions.push(
      "Include a valid email address, phone number, and links to LinkedIn and GitHub in the header."
    );
  }

  if (detectedSkills.length >= 6) {
    strengths.push(
      `Demonstrates ${detectedSkills.length} recognized technical skills (${detectedSkills.slice(0, 5).join(", ")}).`
    );
  } else {
    weaknesses.push(
      "Relatively few recognized technical skills were detected from the resume text."
    );
    suggestions.push(
      "Group your genuine technical skills cleanly by category (Languages, Frameworks, Databases, Tools)."
    );
  }

  if (atsBreakdown.projects >= 10) {
    strengths.push(
      "Includes a dedicated projects section with action-oriented descriptions."
    );
  } else {
    weaknesses.push(
      "Projects section could be strengthened with clearer scope and outcomes."
    );
    suggestions.push(
      "Describe each project with your role, technology stack, and concrete results."
    );
  }

  if (atsBreakdown.education >= 8) {
    strengths.push("Education credentials and academic metrics are clearly stated.");
  } else {
    weaknesses.push("Education details or graduation timeline could be clearer.");
    suggestions.push(
      "List your institution, degree, graduation year (or expected graduation), and GPA/percentage."
    );
  }

  if (isFresherProfile && atsBreakdown.experience < 10) {
    suggestions.push(
      "As an early-career/fresher candidate, highlight academic capstones, open-source work, or internships with measurable outcomes."
    );
  } else if (atsBreakdown.experience < 8) {
    weaknesses.push(
      "Professional experience or internship details were limited or not clearly headed."
    );
    suggestions.push(
      "Use a clear Experience or Internships heading with dates, role titles, and bullet points."
    );
  }

  if (strengths.length === 0) {
    strengths.push(
      "Text was successfully extracted from the PDF, making it readable by text-based parsers."
    );
  }

  if (weaknesses.length === 0) {
    weaknesses.push(
      "AI qualitative review was unavailable; review bullet clarity and role alignment manually."
    );
  }

  return {
    summary: `Deterministic fallback feedback: your resume scored ${atsScore}/100 on the internal ATS Readiness rubric based on extracted text and PDF structure. Cloud AI commentary was unavailable, so these points reflect deterministic checks only.`,
    strengths: strengths.slice(0, 5),
    weaknesses: weaknesses.slice(0, 5),
    missingSkills: [],
    suggestions: suggestions.slice(0, 6),
  };
};

module.exports = {
  createFallbackAnalysis,
  createResumeFallbackFeedback,
};
