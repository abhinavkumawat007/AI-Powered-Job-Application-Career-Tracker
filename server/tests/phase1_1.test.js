const test = require("node:test");
const assert = require("node:assert/strict");

const {
  SKILLS,
  containsSkill,
  extractSkills,
  displaySkills,
  getSkillEvidence,
} = require("../src/utils/skillUtils");
const {
  deriveProfileTrack,
  analyzeResume,
} = require("../src/controllers/resumeController");
const { evaluateResumeQuality } = require("../src/services/resumeQuality/resumeQualityEngine");
const {
  computeDeterministicJobMatch,
  matchJobDescription,
} = require("../src/controllers/jobMatchController");
const { improveResume } = require("../src/controllers/resumeImproveController");
const { askCareerAI } = require("../src/controllers/aiController");
const {
  AIUnavailableError,
  generateStructuredJSON,
  generateText,
  normalizeStringArray,
  coerceString,
} = require("../src/services/ai/aiService");
const {
  createFallbackAnalysis,
  createResumeFallbackFeedback,
} = require("../src/services/ai/fallbackService");

// ======================================================
// 1. SKILL DETECTION REGRESSION TESTS
// ======================================================

test("Skill detection: prevents Java from matching JavaScript", () => {
  assert.equal(containsSkill("Skills: JavaScript, React", "java"), false);
  assert.equal(containsSkill("Skills: Java, Spring Boot", "java"), true);
  assert.equal(containsSkill("Java/J2EE Developer", "java"), true);
});

test("Skill detection: prevents C from matching C++, C#, Objective-C, USB-C", () => {
  assert.equal(containsSkill("Skills: C++, Python", "c"), false);
  assert.equal(containsSkill("Skills: C#, .NET", "c"), false);
  assert.equal(containsSkill("Experience in Objective-C and USB-C", "c"), false);
  assert.equal(containsSkill("Languages: C, C++, Java", "c"), true);
  assert.equal(containsSkill("Languages: C/C++", "c"), true);
});

test("Skill detection: deduplicates Node.js / NodeJS / Node JS aliases without triggering JS", () => {
  const keys = extractSkills("Built APIs with Node.js, NodeJS, and Node JS");
  assert.equal(keys.filter((k) => k === "nodejs").length, 1);
  assert.equal(keys.includes("javascript"), false);
  const names = displaySkills(keys);
  assert.deepEqual(names, ["Node.js"]);
  assert.equal(getSkillEvidence("Built APIs with Node JS", "javascript"), null);
  assert.equal(
    getSkillEvidence("Built APIs with Node JS", "nodejs"),
    "Built APIs with Node JS"
  );
});

test("Skill detection: JavaScript, Java Script, Java-Script vs Java", () => {
  assert.deepEqual(
    displaySkills(extractSkills("Skills: JavaScript, Java Script, Java-Script")),
    ["JavaScript"]
  );
  assert.equal(containsSkill("Java Script developer", "java"), false);
  assert.equal(containsSkill("Java-Script developer", "java"), false);
  assert.deepEqual(
    displaySkills(extractSkills("Languages: Java and JavaScript")),
    ["Java", "JavaScript"]
  );
});

test("Skill detection: Node JS vs standalone JS", () => {
  assert.deepEqual(
    displaySkills(extractSkills("Backend: Node JS and standalone JS")),
    ["JavaScript", "Node.js"]
  );
});

test("Skill detection: Git vs GitHub and duplicate React/Express aliases", () => {
  assert.deepEqual(displaySkills(extractSkills("Hosted code on GitHub")), [
    "GitHub",
  ]);
  assert.equal(containsSkill("Hosted on GitHub and GitLab", "git"), false);
  assert.deepEqual(
    displaySkills(extractSkills("Version control with Git and GitHub")),
    ["Git", "GitHub"]
  );
  assert.deepEqual(
    displaySkills(extractSkills("Built UI with React.js, ReactJS, and React")),
    ["React.js"]
  );
  assert.deepEqual(
    displaySkills(extractSkills("APIs using Express.js, ExpressJS, and Express")),
    ["Express.js"]
  );
});

test("Skill detection: OOP, DSA, Tailwind CSS, JWT, and newly added technologies", () => {
  const resume = `
Core Concepts: Object-Oriented Programming, OOP, Data Structures and Algorithms, DSA, DBMS, Operating Systems, Computer Networks
Frontend: HTML, CSS, Angular, Vue.js, Next.js, Tailwind CSS, Bootstrap
Backend & APIs: Django, Flask, FastAPI, Spring Boot, REST APIs, JSON Web Token, JWT, Postman
Databases: SQL, MySQL, PostgreSQL, MongoDB, Redis, SQLite
Cloud & DevOps: AWS, Azure, GCP, Docker, Kubernetes, CI/CD, Linux
Data Science & ML: NumPy, Pandas, Matplotlib, Seaborn, Scikit-learn, TensorFlow, PyTorch, Machine Learning, NLP, Deep Learning
Languages & Testing: Go, Rust, Kotlin, R programming, Jest, Pytest, Playwright, Selenium
`;
  const names = displaySkills(extractSkills(resume));

  const expected = [
    "Go",
    "Rust",
    "Kotlin",
    "R",
    "HTML",
    "CSS",
    "Angular",
    "Vue.js",
    "Next.js",
    "Tailwind CSS",
    "Bootstrap",
    "Django",
    "Flask",
    "FastAPI",
    "Spring Boot",
    "SQL",
    "MySQL",
    "PostgreSQL",
    "MongoDB",
    "Redis",
    "SQLite",
    "AWS",
    "Azure",
    "GCP",
    "Docker",
    "Kubernetes",
    "CI/CD",
    "Linux",
    "NumPy",
    "Pandas",
    "Matplotlib",
    "Seaborn",
    "Scikit-learn",
    "TensorFlow",
    "PyTorch",
    "Machine Learning",
    "NLP",
    "Deep Learning",
    "Jest",
    "Pytest",
    "Playwright",
    "Selenium",
    "Data Structures & Algorithms",
    "OOP",
    "DBMS",
    "Operating Systems",
    "Computer Networks",
    "REST APIs",
    "JWT",
    "Postman",
  ];

  for (const skill of expected) {
    assert.ok(names.includes(skill), `Expected ${skill} to be detected`);
  }
  assert.equal(Object.keys(SKILLS).length >= 60, true);
});

test("Skill detection: avoids ambiguous short tokens in unrelated prose", () => {
  const prose = `
I wish to express my interest in your team. We should go to market quickly and are ready to go forward.
Worked on R&D initiatives, B2C digital products, USB-C hardware integration, and legitimate C-level reporting.
`;
  const names = displaySkills(extractSkills(prose));
  assert.equal(names.includes("C"), false);
  assert.equal(names.includes("R"), false);
  assert.equal(names.includes("Go"), false);
  assert.equal(names.includes("Git"), false);
  assert.equal(names.includes("Express.js"), false);
});

// ======================================================
// 2. ATS READINESS SCORING RUBRIC TESTS
// ======================================================

test("Canonical skill detection & profile track: resists keyword stuffing, duplicate aliases, and keeps fresher/experienced track fair", () => {
  const normalSkills = displaySkills(
    extractSkills("Technical Skills\nReact, Node.js, MongoDB", { category: "technical" })
  );
  const stuffedSkills = displaySkills(
    extractSkills("Technical Skills\nReact React React React, Node.js NodeJS, MongoDB MongoDB", { category: "technical" })
  );
  assert.deepEqual(stuffedSkills, normalSkills);

  const fresherResume = `
Jane Doe
jane@example.com | +1 555-234-5678 | github.com/jane | linkedin.com/in/jane

Education
B.Tech in Computer Science (Expected 2026)

Technical Skills
JavaScript, TypeScript, React, Node.js, Express, MongoDB, SQL, Git

Projects
Career Tracker Platform | Jan 2025 - Present
- Built a full-stack web application in Node.js and MongoDB to resolve slow search latency across job records.
- Implemented REST APIs with Express.js and JWT authentication to isolate per-user dashboards safely.
`;
  const experiencedResume = `
John Smith
john@example.com | +1 555-876-5432 | github.com/john | linkedin.com/in/john

Experience
Software Engineer | Acme Corp | Jan 2022 - Present
- Engineered distributed REST APIs in Node.js and PostgreSQL with connection pooling to handle burst traffic without timeouts.
- Refactored React and TypeScript frontend architecture across core dashboards to eliminate duplicate network requests.

Education
B.S. in Computer Science, 2021

Technical Skills
JavaScript, TypeScript, React, Node.js, PostgreSQL, Docker, AWS, Git
`;
  const fresherRq = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: fresherResume, pages: [fresherResume], totalPages: 1 });
  const expRq = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: experiencedResume, pages: [experiencedResume], totalPages: 1 });

  assert.equal(deriveProfileTrack(fresherRq), "fresher");
  assert.equal(deriveProfileTrack(expRq), "experienced");
  assert.equal(fresherRq.assessmentStatus, "completed");
  assert.equal(expRq.assessmentStatus, "completed");
});

// ======================================================
// 3. JOB MATCHER DETERMINISTIC TESTS
// ======================================================

test("Job Matcher: preserves 75/25 weighting, evidence, and ambiguous skill boundaries", () => {
  const resume = `
Alex Dev
Skills: JavaScript, React.js, NodeJS, MongoDB, Git
Projects:
- Developed REST APIs using NodeJS and MongoDB for a job tracker.
`;
  const jd = `
Requirements:
Java, JavaScript, React, Node.js, Docker
Preferred:
AWS, MongoDB
`;
  const match = computeDeterministicJobMatch(resume, jd);

  // Java must NOT match JavaScript
  assert.equal(match.matchedSkills.includes("Java"), false);
  assert.equal(match.missingSkills.includes("Java"), true);
  // NodeJS must match Node.js
  assert.equal(match.matchedSkills.includes("Node.js"), true);
  // Required: 3 of 5 matched (JS, React, Node.js) -> 45/75; Preferred: 1 of 2 (MongoDB) -> 12.5/25 => 58
  assert.equal(match.matchScore, 58);
  assert.equal(match.breakdown.required.matched, 3);
  assert.equal(match.breakdown.required.total, 5);
  assert.equal(match.breakdown.preferred.matched, 1);
  assert.equal(match.breakdown.preferred.total, 2);
  assert.ok(
    match.matchedSkillEvidence.some(
      (e) => e.skill === "Node.js" && e.evidence.includes("NodeJS")
    )
  );
});

// ======================================================
// 4. AI SERVICE FAILOVER, TIMEOUT & VALIDATION TESTS
// ======================================================

test("AI Service: Gemini failure triggers immediate Groq fallback", async () => {
  const res = await generateStructuredJSON({
    task: "test-failover",
    prompt: "test",
    providerPriority: "gemini,groq",
    providers: {
      gemini: async () => {
        const err = new Error("503 Service Unavailable");
        err.status = 503;
        throw err;
      },
      groq: async () =>
        JSON.stringify({
          summary: "Aligned with React and Node.js.",
          keywordGaps: ["Docker"],
          recommendations: ["Containerize an app with Docker."],
        }),
    },
  });

  assert.equal(res.provider, "Groq");
  assert.equal(res.isFallback, false);
  assert.equal(res.data.summary, "Aligned with React and Node.js.");
  assert.equal(res.timings.attempts.length, 2);
  assert.equal(res.timings.attempts[0].status, "failed");
  assert.equal(res.timings.attempts[1].status, "succeeded");
});

test("AI Service: configurable priority can prefer Groq before Gemini", async () => {
  const res = await generateText({
    task: "test-priority",
    prompt: "Hello",
    providerPriority: "groq,gemini",
    providers: {
      groq: async () => "Groq response",
      gemini: async () => "Gemini response",
    },
  });

  assert.equal(res.provider, "Groq");
  assert.equal(res.text, "Groq response");
  assert.equal(res.timings.attempts.length, 1);
});

test("AI Service: provider timeout triggers abort & fallback promptly", async () => {
  let aborted = false;

  const res = await generateStructuredJSON({
    task: "test-timeout",
    prompt: "test",
    perProviderTimeoutMs: 60,
    totalDeadlineMs: 500,
    providerPriority: "gemini,groq",
    providers: {
      gemini: (_prompt, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            aborted = true;
            const e = new Error("Aborted");
            e.name = "AbortError";
            reject(e);
          });
        }),
      groq: async () =>
        '```json\n{"summary":"Recovered via Groq","keywordGaps":[],"recommendations":["Keep improving"]}\n```',
    },
  });

  assert.equal(aborted, true);
  assert.equal(res.provider, "Groq");
  assert.equal(res.data.summary, "Recovered via Groq");
});

test("AI Service: handles malformed JSON & coerces object items safely", async () => {
  assert.equal(coerceString({ title: "Docker", detail: "Learn basics" }), "Docker: Learn basics");
  assert.deepEqual(
    normalizeStringArray([{ text: "Add tests" }, "Use TypeScript", null]),
    ["Add tests", "Use TypeScript"]
  );

  // Both providers fail (malformed JSON + outage) -> deterministic fallback
  const res = await generateStructuredJSON({
    task: "test-both-fail",
    prompt: "test",
    providerPriority: "gemini,groq",
    providers: {
      gemini: async () => "not-json-at-all",
      groq: async () => {
        throw new Error("Network failure");
      },
    },
    fallback: () =>
      createFallbackAnalysis({
        missingTechnicalSkills: ["Docker"],
      }),
  });

  assert.equal(res.provider, "Rule-based");
  assert.equal(res.isFallback, true);
  assert.ok(res.data.summary.includes("Deterministic fallback"));

  // Resume feedback fallback test
  const rf = createResumeFallbackFeedback({
    atsScore: 68,
    atsBreakdown: { contactInformation: 8, projects: 12, education: 10, experience: 9 },
    detectedSkills: ["React.js", "Node.js"],
    isFresherProfile: true,
  });
  assert.ok(rf.strengths.length > 0);
  assert.ok(rf.suggestions.length > 0);
});

test("AI Service: throws AIUnavailableError when no fallback is provided", async () => {
  await assert.rejects(
    () =>
      generateText({
        task: "test-no-fallback",
        prompt: "test",
        providerPriority: "gemini,groq",
        providers: {
          gemini: async () => {
            throw new Error("503");
          },
          groq: async () => {
            throw new Error("429");
          },
        },
      }),
    (err) => err instanceof AIUnavailableError && err.statusCode === 503
  );
});

// ======================================================
// 5. CONTROLLER INPUT VALIDATION TESTS
// ======================================================

const createMockRes = () => {
  const out = { statusCode: 200, body: null };
  return {
    status(code) {
      out.statusCode = code;
      return this;
    },
    json(payload) {
      out.body = payload;
      return out;
    },
    _out: out,
  };
};

test("Controllers reject empty inputs and missing PDFs cleanly with 400", async () => {
  const res1 = createMockRes();
  await improveResume({ body: { section: "   " } }, res1);
  assert.equal(res1._out.statusCode, 400);
  assert.equal(res1._out.body.success, false);

  const res2 = createMockRes();
  await askCareerAI({ body: { question: "" }, user: { _id: "u1" } }, res2);
  assert.equal(res2._out.statusCode, 400);

  const res3 = createMockRes();
  await analyzeResume({ query: {}, body: {} }, res3);
  assert.equal(res3._out.statusCode, 400);

  const res4 = createMockRes();
  await matchJobDescription({ query: {}, body: { jobDescription: "React" } }, res4);
  assert.equal(res4._out.statusCode, 400);
});

test("Controllers reject corrupted/invalid PDFs cleanly with 400", async () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const path = require("node:path");

  const tmp1 = path.join(os.tmpdir(), `bad-resume-${Date.now()}-1.pdf`);
  const tmp2 = path.join(os.tmpdir(), `bad-resume-${Date.now()}-2.pdf`);
  fs.writeFileSync(tmp1, "not-a-valid-pdf-binary");
  fs.writeFileSync(tmp2, "not-a-valid-pdf-binary");

  const resA = createMockRes();
  await analyzeResume({ file: { path: tmp1 }, query: {}, body: {} }, resA);
  assert.equal(resA._out.statusCode, 400);
  assert.equal(resA._out.body.success, false);

  const resB = createMockRes();
  await matchJobDescription(
    { file: { path: tmp2 }, query: {}, body: { jobDescription: "React developer" } },
    resB
  );
  assert.equal(resB._out.statusCode, 400);
  assert.equal(resB._out.body.success, false);
});
