const test = require("node:test");
const assert = require("node:assert/strict");

const {
  extractContactSignals,
} = require("../src/services/ats/contactExtractorService");
const {
  parseResumeSections,
} = require("../src/services/ats/sectionParserService");
const {
  evaluateATSCompatibility,
} = require("../src/services/ats/atsCompatibilityEngine");
const {
  evaluateResumeQuality,
} = require("../src/services/resumeQuality/resumeQualityEngine");
const {
  parseResumeContent,
} = require("../src/services/resumeQuality/resumeContentParser");
const {
  classifyCanonicalSkillEvidence,
  assessPracticalSkillEvidence,
} = require("../src/services/resumeQuality/skillEvidenceAssessment");
const {
  assessAchievementsAndImpact,
  extractMeaningfulMetricClaim,
} = require("../src/services/resumeQuality/achievementAssessment");
const {
  parseJobRequirements,
} = require("../src/services/jobMatch/jobRequirementParser");
const {
  evaluateJobMatch,
} = require("../src/services/jobMatch/jobMatchEngine");
const {
  groundResumeFeedback,
  groundResumeImprovement,
  groundJobMatchFeedback,
} = require("../src/utils/aiGroundingUtils");
const {
  buildResumePrompt,
} = require("../src/controllers/resumeController");
const {
  improveResumeContent,
} = require("../src/controllers/resumeImproveController");
const {
  buildCareerPrompt,
  generateCareerGuidance,
} = require("../src/controllers/aiController");
const { AIUnavailableError } = require("../src/services/ai/aiService");

const FIXED_NOW = new Date("2026-10-15T00:00:00Z");

const makeExtraction = (text) => ({
  status: "ok",
  readable: true,
  hasMeaningfulText: true,
  text,
  pages: [text],
  totalPages: 1,
  info: {},
  pageInfos: [],
});

// ============================================================================
// BUG-23: Phone Number Extraction & Country Validation
// ============================================================================
test("BUG-23: extracts +91-XXXXXXXXXX, spaced/grouped, Unicode separators & rejects IDs/overlong numbers", () => {
  const headerOf = (text) => ({
    resumeText: text,
    headerLines: parseResumeSections(text).sectionBlocks.header || [],
  });

  const hyphenPlus91 = extractContactSignals(
    headerOf("Aarav Demo\n+91-9876543210 | aarav@example.com\nEDUCATION\nB.Tech CS")
  );
  assert.equal(hyphenPlus91.hasPhone, true, "Must detect +91-XXXXXXXXXX phone");

  const spacedPlus91 = extractContactSignals(
    headerOf("Aarav Demo\n+91 98765 43210 | aarav@example.com\nEDUCATION")
  );
  assert.equal(spacedPlus91.hasPhone, true, "Must detect +91 XXXXX XXXXX phone");

  const unicodePlus91 = extractContactSignals(
    headerOf("Aarav Demo\n+91\u201198765\u00a043210 | aarav@example.com\nEDUCATION")
  );
  assert.equal(unicodePlus91.hasPhone, true, "Must normalize Unicode dash and NBSP");

  const usFormatted = extractContactSignals(
    headerOf("Jordan Doe\n+1 (415) 555-0192 | jordan@example.com\nEDUCATION")
  );
  assert.equal(usFormatted.hasPhone, true, "Must detect +1 (XXX) XXX-XXXX phone");

  const plainHeaderIndia = extractContactSignals(
    headerOf("Meera Nair\n9876543210 | meera@example.com\nEDUCATION")
  );
  assert.equal(plainHeaderIndia.hasPhone, true, "Must detect plain 10-digit Indian mobile in header");

  const regIdRejected = extractContactSignals(
    headerOf("Meera Nair\nmeera@example.com\nReg No: 9876543210\nCertificate ID: 9123456789\nEDUCATION")
  );
  assert.equal(regIdRejected.hasPhone, false, "Must reject Registration/Certificate IDs");

  const overlongInvalid = extractContactSignals(
    headerOf("Meera Nair\n+91-987654321012345 | meera@example.com\nEDUCATION")
  );
  assert.equal(overlongInvalid.hasPhone, false, "Must reject invalid overlong +91 digit count");
});

// ============================================================================
// BUG-24: Optional Resume Headings & Research Separation
// ============================================================================
test("BUG-24: recognizes LANGUAGES & optional headings cleanly and keeps Research distinct from Projects", () => {
  const resume = `
Riya Sample
+91-9876543210 | riya@example.com | https://github.com/riya-demo

EDUCATION
B.Tech Computer Science | Metro Institute | Expected May 2026

TECHNICAL SKILLS
JavaScript, React.js, Node.js, Python

PROJECTS
CareerAI Tracker | 2025
- Built REST APIs with Node.js and Express.js for workflow management.

RESEARCH
NLP Latency Benchmark Study | 2025
- Benchmarked tokenizer throughput across transformer inference pipelines.

LANGUAGES
English, Hindi

VOLUNTEER EXPERIENCE
Campus Coding Mentor | 2024

RELEVANT COURSEWORK
Data Structures, Operating Systems

AWARDS AND HONORS
Hackathon Finalist 2025
`;

  const parsed = parseResumeSections(resume);
  assert.equal(parsed.unrecognizedHeadings.length, 0, "Optional conventional headings must not trigger unrecognized deductions");
  assert.ok(parsed.foundSections.includes("languages"));
  assert.ok(parsed.foundSections.includes("volunteer"));
  assert.ok(parsed.foundSections.includes("coursework"));
  assert.ok(parsed.foundSections.includes("achievements"));
  assert.ok(parsed.foundSections.includes("research"));
  assert.ok(parsed.foundSections.includes("projects"));

  // Research must remain distinguishable from Projects & not leak into Projects
  assert.equal(
    parsed.sectionBlocks.projects.some((l) => /tokenizer|NLP Latency/i.test(l)),
    false,
    "Research lines must not contaminate Projects section"
  );
  assert.equal(
    parsed.sectionBlocks.projects.some((l) => /English, Hindi/i.test(l)),
    false,
    "Languages section must terminate preceding sections cleanly"
  );

  const ats = evaluateATSCompatibility(makeExtraction(resume), { now: FIXED_NOW });
  const headingCheck = ats.checks.find((c) => c.id === "sec_heading_isolation");
  assert.equal(headingCheck.status, "Passed");
});

// ============================================================================
// BUG-22: Required vs Preferred JD Classification & Formatting Variants
// ============================================================================
test("BUG-22: classifies Required Skills, Preferred Skills & Responsibilities accurately across Markdown/bullet/inline variants", () => {
  const jdStandard = `
Required Skills:
- JavaScript
- React.js
- Node.js
- Express.js
- MongoDB
- REST APIs
- Git and GitHub
- Problem-solving skills
- Communication skills

Preferred Skills:
- TypeScript
- Docker
- AWS

Responsibilities:
- Develop and maintain web applications.
- Build and integrate REST APIs.
- Work with databases and backend services.
- Debug and troubleshoot application issues.
- Collaborate with team members.
`;

  const jdMarkdown = `
### **Required Skills:**
• JavaScript
• React.js
• Node.js
• Express.js
• MongoDB
• REST APIs
• Git and GitHub
• Problem-solving skills
• Communication skills

### **Nice to Have (Preferred Skills):**
• TypeScript
• Docker
• AWS

## Responsibilities:
- Develop and maintain web applications.
- Build and integrate REST APIs.
`;

  for (const jd of [jdStandard, jdMarkdown]) {
    const parsed = parseJobRequirements(jd);
    const reqKeys = parsed.requiredSkillGroups.flatMap((g) => g.items.map((i) => i.key));
    const prefKeys = parsed.preferredSkillGroups.flatMap((g) => g.items.map((i) => i.key));

    assert.ok(reqKeys.includes("javascript"));
    assert.ok(reqKeys.includes("react"));
    assert.ok(reqKeys.includes("nodejs"));
    assert.ok(reqKeys.includes("express"));
    assert.ok(reqKeys.includes("mongodb"));
    assert.ok(reqKeys.includes("restApis"));
    assert.ok(reqKeys.includes("git"));
    assert.ok(reqKeys.includes("github"));

    assert.equal(reqKeys.includes("typescript"), false, "TypeScript must NOT leak into Required Skills");
    assert.equal(reqKeys.includes("docker"), false, "Docker must NOT leak into Required Skills");
    assert.equal(reqKeys.includes("aws"), false, "AWS must NOT leak into Required Skills");

    assert.deepEqual(
      prefKeys.sort(),
      ["aws", "docker", "typescript"],
      "Preferred Skills must contain exactly TypeScript, Docker, AWS"
    );
  }

  // Lowercase prose mention of "preferred" inside Required section must not flip the section unconditionally
  const jdProse = `
Required Skills:
- Node.js (experience with Linux deployment is preferred by some teams)
- PostgreSQL
`;
  const parsedProse = parseJobRequirements(jdProse);
  assert.ok(
    parsedProse.requiredSkillGroups.flatMap((g) => g.items.map((i) => i.key)).includes("postgresql"),
    "PostgreSQL on next line must remain in Required Skills"
  );

  // Full Job Match evaluation must mark Preferred Skills as Assessable (not Not applicable)
  const resume = `
Alex Dev | +91-9876543210 | alex@example.com
EDUCATION
B.Tech CS | Metro U | 2024
TECHNICAL SKILLS
JavaScript, React.js, Node.js, Express.js, MongoDB, Git, GitHub
PROJECTS
Web Platform | 2025
- Built web applications and integrated REST APIs with Express.js and MongoDB for workflow portals.
- Collaborated on database backend services and debugged application issues using Git.
`;
  const match = evaluateJobMatch(resume, jdStandard, { now: FIXED_NOW });
  const prefCrit = match.criteria.find((c) => c.id === "pref_skills_alignment");
  assert.equal(prefCrit.applicableWeight, 15, "Preferred skills category must have 15 pts applicable weight");
  assert.notEqual(prefCrit.status, "Not applicable");
});

// ============================================================================
// BUG-25 & BUG-33: Calibrated 6-Tier Skill Evidence Hierarchy & Full Reconciliation
// ============================================================================
test("BUG-25 & BUG-33: enforces 6-tier evidence hierarchy, rejects verb-only/artifact-only 0.85x, and reconciles all skill buckets", () => {
  const resume = `
Kiran Dev | +91-9876543210 | kiran@example.com

EDUCATION
B.Tech CS | Metro U | 2025

TECHNICAL SKILLS
Node.js, Express.js, Python, Docker, TypeScript, Tailwind CSS

PROJECTS
Billing Engine | 2025
- Architected multi-tenant REST APIs with Express.js middleware, JWT authentication, and indexing.
- Built billing routes using Node.js.
- Worked on Redis features.
- Tech stack: Python, TypeScript
Stub App | 2024
- Tech stack: Docker

HOBBIES
Read technical blogs about Kubernetes and GraphQL.
`;
  const jd = `
Required Skills:
- Express.js
- Node.js
- Python
- Tailwind CSS
- Redis
- Kubernetes
`;

  const match = evaluateJobMatch(resume, jd, { now: FIXED_NOW });
  const reqCrit = match.criteria.find((c) => c.id === "req_technical_skills");
  const bySkill = Object.fromEntries(
    reqCrit.requirementEvaluations.map((e) => [e.items[0].skill, e])
  );

  assert.equal(bySkill["Express.js"].scoreRatio, 1.0, "Detailed implementation = 1.0x");
  assert.equal(bySkill["Node.js"].scoreRatio, 0.85, "Clear practical contribution = 0.85x");
  assert.equal(bySkill["Python"].scoreRatio, 0.7, "Substantive project Tech stack = 0.7x");
  assert.equal(bySkill["Tailwind CSS"].scoreRatio, 0.6, "Standalone Skills list = 0.6x");
  assert.equal(bySkill["Redis"].scoreRatio, 0.3, "Weak mention without contribution = 0.3x");
  assert.equal(bySkill["Kubernetes"].scoreRatio, 0.0, "Unrelated Hobbies prose = 0.0x");

  // Guard: Verb alone ("Worked with" / "Built something") or artifact alone must NEVER grant >= 0.85x
  const verbOrArtifactOnlyResume = `
Sam Dev | sam@example.com
EDUCATION
B.Tech CS | College | 2025
PROJECTS
Solo Project | 2025
- Implemented components with Go.
- Authentication middleware and PostgreSQL schema.
TECHNICAL SKILLS
Go, PostgreSQL
`;
  const parsed = parseResumeContent(makeExtraction(verbOrArtifactOnlyResume));
  const evidence = classifyCanonicalSkillEvidence(parsed);
  const goEv = evidence.skills.find((s) => s.key === "go");
  const pgEv = evidence.skills.find((s) => s.key === "postgresql");
  assert.notEqual(goEv?.level, "clear_contribution", "Verb alone must not reach 0.85x");
  assert.notEqual(goEv?.level, "detailed_implementation", "Verb alone must not reach 1.0x");
  assert.notEqual(pgEv?.level, "clear_contribution", "Artifact alone must not reach 0.85x");

  // Mutually exclusive bucket reconciliation in Resume Quality (sum === allDetected.length)
  const rqSkillResult = assessPracticalSkillEvidence(parsed);
  const contextCheck = rqSkillResult.checks.find((c) => c.id === "skl_practical_context");
  const countsMatch = contextCheck.evidence.match(
    /(\d+) detailed implementation, (\d+) clear contribution, (\d+) project-associated, (\d+) list-only, (\d+) mention-only, (\d+) unrelated\/intent-only across (\d+) detected canonical/
  );
  assert.ok(countsMatch, `Expected full 6-bucket evidence summary, got: ${contextCheck.evidence}`);
  const bucketSum =
    Number(countsMatch[1]) +
    Number(countsMatch[2]) +
    Number(countsMatch[3]) +
    Number(countsMatch[4]) +
    Number(countsMatch[5]) +
    Number(countsMatch[6]);
  assert.equal(bucketSum, Number(countsMatch[7]), "All skill buckets must sum exactly to detected canonical total");
});

// ============================================================================
// BUG-26 & BUG-27: ML/Testing Achievements, Line Wrap, Keyword Stuffing Exemption
// ============================================================================
test("BUG-26 & BUG-27: recognizes wrapped ML metrics/tests, restricts bare buzzwords, and exempts Tech stack lines", () => {
  const resume = `
Neha ML | +91-9876543210 | neha@example.com

EDUCATION
B.Tech Computer Science | Metro U | 2025

TECHNICAL SKILLS
Python, Scikit-learn, Pandas, NumPy, Matplotlib, Node.js, Express.js, MongoDB, Jest, Git

PROJECTS
House Price Predictor | 2025
- Evaluated 5 regression models on 45,000+ pricing records,
achieving R² = 0.8552 with leak-free preprocessing.
- Tech stack: Python, Pandas, NumPy, Scikit-learn, Matplotlib
API Platform | 2025
- Implemented 20 automated tests covering REST validation and role-based workflows.
- Tech stack: Node.js, Express.js, MongoDB, Jest, Git
`;

  const parsed = parseResumeContent(makeExtraction(resume));
  const achChecks = assessAchievementsAndImpact(parsed);
  const outcomes = achChecks.find((c) => c.id === "ach_concrete_outcomes");
  const depth = achChecks.find((c) => c.id === "ach_impact_evidence_depth");

  assert.equal(outcomes.earnedPoints, 10, "Wrapped ML metrics + automated tests must earn full outcomes credit");
  assert.equal(depth.earnedPoints, 10, "R² = 0.8552 + 20 automated tests must earn full impact depth");

  // Bare buzzwords without implementation/resolution context must NOT auto-earn full depth
  const buzzwordClaim = extractMeaningfulMetricClaim(
    "Used JWT authentication, API validation, and fallback architecture."
  );
  assert.equal(buzzwordClaim, null, "Bare buzzword mentions must not count as metric claims");

  const buzzOnlyResume = makeExtraction(`
Test User | test@example.com
EDUCATION
B.Tech Computer Science | Metro State University | May 2025
PROJECTS
Application Backend Portal | Jan 2025 - May 2025
- Backend portal built with Express.js that uses JWT authentication, API validation, and multi-provider fallback architecture for request routing.
TECHNICAL SKILLS
Node.js, Express.js, JavaScript
`);
  const buzzRq = evaluateResumeQuality(buzzOnlyResume, { now: FIXED_NOW });
  assert.equal(buzzRq.assessmentStatus, "completed");
  const buzzDepth = buzzRq.checks.find((c) => c.id === "ach_impact_evidence_depth");
  assert.equal(buzzDepth.earnedPoints, 0, "Bare JWT/fallback mentions without implementation/outcome must not auto-earn depth");

  // Tech stack lines must NOT trigger keyword-stuffing penalties, whereas manipulative spam MUST with evidence excerpt
  const mlRq = evaluateResumeQuality(makeExtraction(resume), { now: FIXED_NOW });
  const mlUnique = mlRq.checks.find((c) => c.id === "wrt_uniqueness_conciseness");
  assert.equal(mlUnique.status, "Passed", "Legitimate Tech stack lines must not fail keyword-stuffing check");

  const spamResume = makeExtraction(`
Spam User | spam@example.com
EDUCATION
B.Tech CS | Metro U | 2025
PROJECTS
Portal | 2025
- React React React React React React React React React React app
- Node.js Python Java C++ Docker Kubernetes AWS Azure GCP Redis MongoDB SQL Git
TECHNICAL SKILLS
React, Node.js, Python
`);
  const spamRq = evaluateResumeQuality(spamResume, { now: FIXED_NOW });
  const spamUnique = spamRq.checks.find((c) => c.id === "wrt_uniqueness_conciseness");
  assert.notEqual(spamUnique.status, "Passed", "Manipulative repetitive keyword spam must fail");
  assert.ok(/Triggered by:/i.test(spamUnique.evidence), "Confirmed stuffing penalty must include privacy-safe excerpt");
});

// ============================================================================
// BUG-28 & BUG-29: Post-Generation Grounding Checks & Selected-Text-Only Improve
// ============================================================================
test("BUG-28 & BUG-29: catches false AI contradictions, defaults Resume Improve to selected-text-only, and fixes What Changed", async () => {
  const resumeText = `
Aarav Sample | +91-9876543210 | aarav@example.com | https://github.com/aarav-dev
EDUCATION
B.Tech CS | Metro Institute (CGPA: 7.4/10) | 2025
PROJECTS
ML App | 2025
- Evaluated 5 regression models achieving R² = 0.8552 and reduced query latency by 25%.
TECHNICAL SKILLS
Python, JavaScript, Node.js
LANGUAGES
English, Hindi
`;

  const prompt = buildResumePrompt({
    resumeText,
    atsScore: 98,
    atsBreakdown: {},
    detectedSkills: ["Python", "JavaScript", "Node.js"],
    profileTrack: "fresher",
  });
  assert.ok(prompt.includes("GitHub Profile: present"), "Structured evidence must declare detected GitHub link");
  assert.ok(prompt.includes("candidate-reported"), "Structured evidence must label metrics as candidate-reported");
  assert.ok(prompt.includes("Declared Languages"), "Structured evidence must include declared languages");

  // Deterministic post-generation filter catches contradictory weaknesses
  const grounded = groundResumeFeedback(
    {
      summary: "Solid fresher profile with candidate-reported metrics.",
      strengths: ["Built Python ML models achieving R² = 0.8552."],
      weaknesses: [
        "No quantified metrics or measurable impact included.",
        "Missing a GitHub profile link.",
        "Weak CGPA of 7.4/10 compared to top applicants.",
        "Project section lacks deployment details.",
      ],
      missingSkills: ["Python", "Docker"],
      suggestions: ["Add a GitHub link to showcase your code."],
    },
    resumeText
  );

  assert.deepEqual(grounded.weaknesses, ["Project section lacks deployment details."]);
  assert.deepEqual(grounded.suggestions, []);
  assert.deepEqual(grounded.missingSkills, ["Docker"]);
  assert.ok(grounded.groundingWarnings.length >= 3);

  // BUG-29: Selected-text-only by default rejects skills from full resume unless includeFullContext: true
  await assert.rejects(
    () =>
      improveResumeContent({
        section: "Built an API with Node.js.",
        resumeText: "Skills: Node.js, Docker, Kubernetes",
        // includeFullContext omitted -> defaults to false
        providers: {
          groq: async () =>
            JSON.stringify({
              original: "Built an API with Node.js.",
              improved: "Built a containerized Docker API with Node.js.",
              changes: ["Referenced Docker from profile."],
            }),
          gemini: async () =>
            JSON.stringify({
              original: "Built an API with Node.js.",
              improved: "Deployed Kubernetes APIs with Node.js.",
              changes: ["Referenced Kubernetes."],
            }),
        },
      }),
    (err) => err instanceof AIUnavailableError && err.statusCode === 503
  );

  // What Changed correction when AI claims existing keywords were newly added
  const { result: improvedRes } = await improveResumeContent({
    section: "Built a REST API with Node.js and Express.js.",
    providers: {
      groq: async () =>
        JSON.stringify({
          original: "Built a REST API with Node.js and Express.js.",
          improved: "Engineered scalable REST API endpoints using Node.js and Express.js.",
          changes: ["Added relevant keywords Node.js and Express.js for ATS visibility."],
        }),
    },
  });
  assert.ok(
    improvedRes.changes.every((c) => !/added relevant keywords node\.js/i.test(c)),
    "What Changed must not falsely claim existing keywords were newly added"
  );

  // Job Match post-generation grounding filters contradictory missing-skill claims
  const jmGrounded = groundJobMatchFeedback(
    {
      summary: "Good Node.js fit.",
      keywordGaps: ["Node.js is missing from resume", "AWS"],
      recommendations: ["Missing GitHub profile link.", "Gain hands-on AWS deployment experience."],
    },
    {
      resumeText,
      jobDescription: "Required: Node.js, AWS",
      verifiedContext: { matchedSkills: ["Node.js"] },
    }
  );
  assert.deepEqual(jmGrounded.keywordGaps, ["AWS"]);
  assert.deepEqual(jmGrounded.recommendations, ["Gain hands-on AWS deployment experience."]);
});

// ============================================================================
// Career Assistant Prompt Rules (Event Dates, AppliedDate Separation, Skill Inference)
// ============================================================================
test("Career Assistant: enforces interviewDate vs appliedDate separation, avoids inferring unverified skills, and passes roadmap goals", async () => {
  const prompt = buildCareerPrompt({
    question: "Tell me about my recent interviews and what skills I have.",
    applications: [
      {
        company: "Acme Corp",
        role: "React & Python Developer",
        status: "Interview",
        appliedDate: new Date("2026-10-10T00:00:00Z"),
        interviewDate: null,
      },
    ],
    temporal: { isoDate: "2026-10-15", promptBlock: "Current Date: 2026-10-15" },
    timeZone: "Asia/Kolkata",
    isTimezoneFallback: false,
  });

  assert.ok(prompt.includes('NEVER substitute "appliedDate"'), "Must forbid appliedDate substitution");
  assert.ok(prompt.includes("interviewDate"), "Must reference interviewDate explicitly");
  assert.ok(prompt.includes("Do NOT invent, assume, or infer technical skills"), "Must forbid inferring skills from applied role titles");

  // Roadmap smoke check with measurable daily goal support
  let capturedPrompt = "";
  const guidance = await generateCareerGuidance({
    question: "Give me a 30-day backend interview prep roadmap for 45 mins/day",
    applications: [],
    timeZone: "Asia/Kolkata",
    now: FIXED_NOW,
    providers: {
      groq: async (p) => {
        capturedPrompt = p;
        return JSON.stringify({
          overview: "30-day plan.",
          days: Array.from({ length: 30 }, (_, i) => ({
            day: i + 1,
            focus: `Day ${i + 1} Focus`,
            tasks: [{ title: "Solve 2 SQL queries and revise indexing", minutes: 45 }],
          })),
        });
      },
    },
  });

  assert.ok(capturedPrompt.includes("measurable daily study goals"));
  assert.equal(guidance.roadmap.length, 30);
  assert.ok(guidance.answer.includes("Asia/Kolkata"));
});
