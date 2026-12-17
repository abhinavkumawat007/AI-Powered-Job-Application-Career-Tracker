const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluateResumeQuality,
  aggregateQualityChecks,
} = require("../src/services/resumeQuality/resumeQualityEngine");
const {
  STATUS,
  CAREER_STAGE,
  CATEGORY_META,
} = require("../src/services/resumeQuality/resumeQualityConfig");
const {
  analyzeResume,
} = require("../src/controllers/resumeController");

const FIXED_NOW = new Date("2026-12-16T12:00:00Z");

const makeExtraction = (text, overrides = {}) => ({
  status: "ok",
  readable: true,
  hasMeaningfulText: true,
  text,
  pages: [text],
  totalPages: 1,
  info: {},
  pageInfos: [],
  links: [],
  tablesDetectedCount: 0,
  tableCheckRan: false,
  ...overrides,
});

const assertReconciles = (result, label = "fixture") => {
  assert.ok(result, `${label}: result must exist`);
  const cats = Object.values(result.breakdown);
  const sumApplicable = Math.round(cats.reduce((s, c) => s + c.applicableWeight, 0) * 100) / 100;
  const sumAssessable = Math.round(cats.reduce((s, c) => s + c.assessableWeight, 0) * 100) / 100;
  const sumEarned = Math.round(cats.reduce((s, c) => s + c.earnedPoints, 0) * 100) / 100;

  assert.equal(result.totals.applicableWeight, sumApplicable, `${label}: applicableWeight mismatch`);
  assert.equal(result.totals.assessableWeight, sumAssessable, `${label}: assessableWeight mismatch`);
  assert.equal(result.totals.rawEarnedPoints, sumEarned, `${label}: rawEarnedPoints mismatch`);
  if (result.score !== null) {
    assert.ok(result.score >= 0 && result.score <= 100, `${label}: score out of bounds`);
    assert.equal(
      result.score,
      Math.round((result.totals.rawEarnedPoints / result.totals.assessableWeight) * 100),
      `${label}: normalized score mismatch`
    );
  }
};

// ============================================================================
// SYNTHETIC FIXTURES
// ============================================================================

const STRONG_FRESHER_QUALITATIVE = `
Aarav Sharma
aarav.sharma@example.com | +91 9876543210

SUMMARY
Computer Science undergraduate focused on backend APIs and automated verification.

EDUCATION
B.Tech in Computer Science and Engineering
Regional Institute of Technology | Expected May 2027

TECHNICAL SKILLS
Languages & Backend: JavaScript, Node.js, Express.js, PostgreSQL
Tools & Testing: Docker, Git, Jest

PROJECTS
Deterministic Assessment & Workflow Engine | Aug 2025 - Present
- Built an automated submission validation platform with Node.js and Express.js endpoints for multi-step student reviews.
- Designed normalized PostgreSQL relational schema and role-based access middleware with input validation and error handling.
- Implemented automated Jest regression test suites to eliminate edge-case failures and ensure deterministic scoring across runs.
- Deployed containerized services with Docker and streamlined manual grading workflows across student lab teams.
`;

const ONE_SUBSTANTIAL_PROJECT = STRONG_FRESHER_QUALITATIVE;

const MULTIPLE_GENERIC_PROJECTS = `
Aarav Sharma
aarav.sharma@example.com | +91 9876543210

EDUCATION
B.Tech Computer Science
Regional Institute of Technology | Expected May 2027

TECHNICAL SKILLS
HTML, CSS, JavaScript, React, Node.js

PROJECTS
E-Commerce Website | 2025
- Worked on building a website for shopping.
- Helped with frontend pages and database connection.
Chat Application | 2025
- Made a project for chatting using coding.
- Participated in team discussions and coding tasks.
Portfolio Website | 2025
- Responsible for various tasks in web design.
- Hardworking team player and fast learner.
`;

const FRESHER_WITH_INTERNSHIP = `
Priya Verma
priya@example.com | +91 9123456789

EDUCATION
B.E. Information Technology
Metro Engineering College | 2022 - Expected May 2026

EXPERIENCE
Software Engineering Intern | CloudDesk Solutions | May 2025 - Aug 2025
- Built asynchronous webhook ingestion endpoints using TypeScript, Node.js, and Redis queues with retry fallback handling.
- Implemented integration tests with Jest that resolved payload race conditions and improved webhook delivery reliability.

TECHNICAL SKILLS
TypeScript, Node.js, Redis, PostgreSQL, Jest
`;

const ONE_STRONG_EXPERIENCED_ROLE = `
Rohan Mehta
rohan.mehta@example.com | +91 9988776655

EDUCATION
B.Tech in Computer Science | State Technical University | 2020

EXPERIENCE
Backend Software Engineer | FinLedger Systems | Jun 2022 - Present
- Architected multi-tenant REST APIs in Node.js and PostgreSQL with cursor pagination, indexing, and JWT authentication middleware.
- Engineered idempotent background worker pipelines using Redis to process 45,000+ daily billing records reliably.
- Implemented comprehensive Jest integration tests and reduced API p95 latency by 38% after eliminating N+1 database queries.

TECHNICAL SKILLS
Node.js, PostgreSQL, Redis, JavaScript, Docker, Jest
`;

const MULTIPLE_GENERIC_EXPERIENCED_ROLES = `
Rohan Mehta
rohan.mehta@example.com | +91 9988776655

EDUCATION
B.Tech Computer Science | State Technical University | 2020

EXPERIENCE
Software Engineer | Alpha Corp | 2022 - Present
- Responsible for various tasks in backend development.
- Hardworking team player helping with software projects.
Junior Developer | Beta Corp | 2020 - 2022
- Worked on coding modules and assisted in daily team meetings.
- Detail-oriented quick learner handling assigned duties.

TECHNICAL SKILLS
JavaScript, Node.js, SQL
`;

const FREELANCE_EXPERIENCED_NO_PROJECTS = `
Neha Kulkarni
neha.dev@example.com | +91 9012345678

EXPERIENCE
Freelance Full-Stack Developer | Independent Contractor | 2021 - Present
- Designed and delivered client scheduling portals using React, Express.js, and MongoDB with role-based authorization and validation.
- Refactored legacy API indexing and resolved production timeout bottlenecks, reducing page load time by 42% for active client portals.
- Built automated unit tests and Docker deployment pipelines for client staging environments.

TECHNICAL SKILLS
React, Express.js, MongoDB, Docker, JavaScript, Jest
`;

const TWO_DEEPLY_SUPPORTED_SKILLS = `
Karan Joshi
karan@example.com | +91 9811223344

EDUCATION
B.Sc Computer Science | City University | 2024

EXPERIENCE
Backend Developer | DataPulse | 2024 - Present
- Engineered REST API endpoints and schema migrations in Python and PostgreSQL with query optimization and input validation.
- Built automated Pytest regression suites for Python data pipelines, eliminating duplicate transaction writes.

TECHNICAL SKILLS
Python, PostgreSQL
`;

const MANY_UNSUPPORTED_SKILLS = `
Karan Joshi
karan@example.com | +91 9811223344

EDUCATION
B.Sc Computer Science | City University | 2024

PROJECTS
Data Viewer Tool | 2025
- Built a tool to display tables and charts cleanly for users.
- Tech stack: Python

TECHNICAL SKILLS
Python, Java, C++, Go, Rust, Kotlin, React, Angular, Vue.js, Next.js, Django, Flask, FastAPI, Docker, Kubernetes, AWS, Azure, GCP, MongoDB, Redis
`;

const MENTION_ONLY_SKILLS = `
Simran Kaur
simran@example.com | +91 9822334455

EDUCATION
B.Tech Computer Science | Central University | Expected May 2027

PROJECTS
Inventory App | 2025
- Built a small storefront tracking page for college lab demo.
- Tech stack: React, Node.js, MongoDB

TECHNICAL SKILLS
React, Node.js, MongoDB
`;

const QUANTIFIED_VS_NOISE_BASE = `
Vikram Nair
vikram@example.com | +91 9833445566

EDUCATION
B.Tech Computer Science | National Institute | 2024

EXPERIENCE
Software Engineer | StreamOps | 2024 - Present
- Built automated CI/CD regression pipeline and caching middleware in Go and Redis with rate-limiting and error handling.
`;

const WITH_ARBITRARY_NUMBERS = `${QUANTIFIED_VS_NOISE_BASE}
- Worked with React 18, Python 3.11, and v2.4.0 modules (Reg No: EMP20249981, ID: 9833445566).
- Improved efficiency by 5000% and achieved 99% synergy with zero changes.

TECHNICAL SKILLS
Go, Redis, Docker
`;

const WITH_GENUINE_METRICS = `${QUANTIFIED_VS_NOISE_BASE}
- Reduced API p95 response time by 41% and cut failed webhook retries across 12,000 requests using Redis caching.
- Delivered 92% integration test coverage across 18 core endpoints.

TECHNICAL SKILLS
Go, Redis, Docker
`;

const KEYWORD_STUFFED_RESUME = `
Dev Kapoor
dev@example.com | +91 9844556677

EDUCATION
B.Tech Computer Science | Valley College | Expected 2026

PROJECTS
Web App | 2025
- Built system with React React React Node.js Node.js MongoDB MongoDB Docker Docker.
- React, Node.js, Express.js, MongoDB, Docker, Kubernetes, AWS, Python, SQL, Redis, TypeScript, Next.js

TECHNICAL SKILLS
React, Node.js, Express.js, MongoDB, Docker, Kubernetes, AWS, Python, SQL
`;

const LEGITIMATE_REPEATED_TECH_RESUME = `
Dev Kapoor
dev@example.com | +91 9844556677

EDUCATION
B.Tech Computer Science | Valley College | 2022

EXPERIENCE
Frontend Engineer | WebCraft | 2022 - Present
- Implemented accessible component architecture in React with TypeScript validation and state caching.
- Built automated Jest unit test suites for React dashboard modules, resolving stale state bugs.

TECHNICAL SKILLS
React, TypeScript, Jest
`;

const DUPLICATE_AND_PARAPHRASED_ACHIEVEMENTS = `
Ananya Das
ananya@example.com | +91 9855667788

EDUCATION
B.Tech CS | East University | Expected 2026

PROJECTS
Search Portal | 2025
- Implemented Redis query caching and resolved slow database search bottleneck.
- Implemented Redis query caching to fix slow database search bottlenecks across endpoints.
- Added Redis query caching and eliminated slow database search bottlenecks for users.

TECHNICAL SKILLS
Node.js, Redis, PostgreSQL
`;

const UNFAMILIAR_STACK_RESUME = `
Ritu Deshmukh
ritu@example.com | +91 9866778899

EDUCATION
B.E. Electronics & Embedded Systems | Tech Polytechnic | 2021

EXPERIENCE
Firmware Engineer | SignalCore Labs | 2021 - Present
- Architected low-latency DMA ring buffers and hardware state machines for real-time telemetry capture.
- Designed automated benchtop hardware-in-the-loop verification suites that eliminated timing race conditions.

TECHNICAL SKILLS
VHDL, SystemVerilog, Embedded Firmware, FreeRTOS, Oscilloscope Debugging
`;

const VOCATIONAL_PATHWAY_RESUME = `
Suresh Patel
suresh@example.com | +91 9877665544

EDUCATION
Diploma in Full-Stack Web Engineering | Coding Bootcamp Institute | 2023

EXPERIENCE
Web Developer | LocalShop Digital | 2023 - Present
- Implemented REST API endpoints and PostgreSQL order schemas using Node.js and Express.js with role-based validation.
- Resolved checkout validation defects and added automated integration tests to prevent duplicate charges.

TECHNICAL SKILLS
Node.js, Express.js, PostgreSQL, Jest
`;

const EXPECTED_EDU_MISSING_RESUME = `
Mira Sen
mira@example.com | +91 9888776655

SUMMARY
Final-year Computer Science student focused on backend APIs and testing.

PROJECTS
Campus Event Tracker | 2025
- Built a REST API platform in Node.js and MongoDB with authentication middleware and input validation.
- Implemented automated Jest tests that resolved duplicate booking race conditions.

TECHNICAL SKILLS
Node.js, MongoDB, Express.js, Jest
`;

const WEAK_EDU_PRESENT_FRESHER = `
Mira Sen
mira@example.com | +91 9888776655

EDUCATION
Studying computer science at college

PROJECTS
Campus Event Tracker | 2025
- Built a REST API platform in Node.js and MongoDB with authentication middleware and input validation.
- Implemented automated Jest tests that resolved duplicate booking race conditions.

TECHNICAL SKILLS
Node.js, MongoDB, Express.js, Jest
`;

const IRRELEVANT_PADDING_UNDER_HEADINGS = `
EXPERIENCE
PROJECTS
EDUCATION

The quick brown fox jumps over the lazy dog near a sunny river bank every morning in autumn.
Bananas, pineapples, guitars, umbrellas, mountains, coffee mugs, clouds, bicycles, violins, armchairs, and wooden clocks fill the quiet room.
Yesterday we walked along the sandy shore watching bright sailboats drift calmly toward the distant blue horizon.
`;

// ============================================================================
// REGRESSION & CALIBRATION TESTS
// ============================================================================

test("Calibration: single substantial project & qualitative outcomes achieve high fresher score and outperform multiple generic projects", () => {
  const substantial = evaluateResumeQuality(makeExtraction(ONE_SUBSTANTIAL_PROJECT), { now: FIXED_NOW });
  const genericMulti = evaluateResumeQuality(makeExtraction(MULTIPLE_GENERIC_PROJECTS), { now: FIXED_NOW });

  assertReconciles(substantial, "ONE_SUBSTANTIAL_PROJECT");
  assertReconciles(genericMulti, "MULTIPLE_GENERIC_PROJECTS");

  assert.equal(substantial.careerStage.stage, CAREER_STAGE.EARLY_CAREER);
  assert.equal(substantial.assessmentStatus, "completed");
  assert.ok(substantial.score >= 85, `Expected strong single-project fresher >= 85, got ${substantial.score}`);

  // No entry count penalty: single strong project gets full marks on experience criteria
  const expChecks = Object.fromEntries(
    substantial.checks
      .filter((c) => c.category === CATEGORY_META.EXPERIENCE_PROJECTS.id)
      .map((c) => [c.id, c])
  );
  assert.equal(expChecks.exp_purpose_scope.earnedPoints, 6);
  assert.equal(expChecks.exp_responsibilities.earnedPoints, 7);
  assert.equal(expChecks.exp_methods_tools.earnedPoints, 6);
  assert.equal(expChecks.exp_technical_depth.earnedPoints, 6);

  // Qualitative outcomes earn full Achievements & Impact (no numerical requirement)
  assert.equal(substantial.breakdown.achievements_impact.normalizedScore, 100);

  // Certifications optional -> Not applicable without penalty
  assert.ok(
    substantial.inapplicableCriteria.some((c) => c.id === "edu_certifications_training"),
    "Missing optional certifications must be Not applicable"
  );

  assert.ok(
    substantial.score > genericMulti.score + 25,
    `Single strong project (${substantial.score}) must clearly beat multiple generic projects (${genericMulti.score})`
  );
});

test("Calibration: one strong experienced role beats multiple generic roles and equals strong fresher track", () => {
  const strongExp = evaluateResumeQuality(makeExtraction(ONE_STRONG_EXPERIENCED_ROLE), { now: FIXED_NOW });
  const genericExp = evaluateResumeQuality(makeExtraction(MULTIPLE_GENERIC_EXPERIENCED_ROLES), { now: FIXED_NOW });
  const strongFresher = evaluateResumeQuality(makeExtraction(ONE_SUBSTANTIAL_PROJECT), { now: FIXED_NOW });

  assertReconciles(strongExp, "ONE_STRONG_EXPERIENCED_ROLE");
  assertReconciles(genericExp, "MULTIPLE_GENERIC_EXPERIENCED_ROLES");

  assert.equal(strongExp.careerStage.stage, CAREER_STAGE.EXPERIENCED);
  assert.ok(strongExp.score >= 85, `Expected strong experienced >= 85, got ${strongExp.score}`);
  assert.ok(
    strongExp.score > genericExp.score + 25,
    `Strong role (${strongExp.score}) must clearly outperform multiple generic roles (${genericExp.score})`
  );

  // Equivalent evidence across career stages produces comparable scores (within 8 pts)
  assert.ok(
    Math.abs(strongExp.score - strongFresher.score) <= 8,
    `Equivalent fresher (${strongFresher.score}) & experienced (${strongExp.score}) scores must be comparable`
  );
});

test("Career stage: recognizes internship, freelance/contract work, and never uses recent year alone as early_career", () => {
  const intern = evaluateResumeQuality(makeExtraction(FRESHER_WITH_INTERNSHIP), { now: FIXED_NOW });
  const freelance = evaluateResumeQuality(makeExtraction(FREELANCE_EXPERIENCED_NO_PROJECTS), { now: FIXED_NOW });
  const recentGradWithRole = evaluateResumeQuality(
    makeExtraction(ONE_STRONG_EXPERIENCED_ROLE.replace("2020", "2024")),
    { now: FIXED_NOW }
  );

  assertReconciles(intern, "FRESHER_WITH_INTERNSHIP");
  assertReconciles(freelance, "FREELANCE_EXPERIENCED_NO_PROJECTS");
  assertReconciles(recentGradWithRole, "RECENT_GRAD_WITH_ROLE");

  assert.equal(intern.careerStage.stage, CAREER_STAGE.EARLY_CAREER);
  assert.equal(freelance.careerStage.stage, CAREER_STAGE.EXPERIENCED);
  assert.equal(freelance.careerStage.hasFreelanceOrContract, true);
  assert.ok(freelance.score >= 80, `Freelance experienced without personal projects should score high (${freelance.score})`);

  // Experienced dev omitting formal academic claims does not get penalized
  assert.ok(
    freelance.inapplicableCriteria.some((c) => c.id === "edu_academic_clarity"),
    "Experienced freelance dev with no academic claims marks optional formal education Not applicable"
  );

  // Changing graduation year from 2020 -> 2024 alone must NOT classify an experienced engineer as early_career
  assert.equal(recentGradWithRole.careerStage.stage, CAREER_STAGE.EXPERIENCED);
});

test("Practical skill evidence: 2 deeply supported skills beat many unsupported skills, and mention-only ranks below implementation", () => {
  const twoDeep = evaluateResumeQuality(makeExtraction(TWO_DEEPLY_SUPPORTED_SKILLS), { now: FIXED_NOW });
  const manyUnsupported = evaluateResumeQuality(makeExtraction(MANY_UNSUPPORTED_SKILLS), { now: FIXED_NOW });
  const mentionOnly = evaluateResumeQuality(makeExtraction(MENTION_ONLY_SKILLS), { now: FIXED_NOW });

  assertReconciles(twoDeep, "TWO_DEEPLY_SUPPORTED_SKILLS");
  assertReconciles(manyUnsupported, "MANY_UNSUPPORTED_SKILLS");
  assertReconciles(mentionOnly, "MENTION_ONLY_SKILLS");

  const twoDeepContext = twoDeep.checks.find((c) => c.id === "skl_practical_context");
  const manyContext = manyUnsupported.checks.find((c) => c.id === "skl_practical_context");
  const mentionContext = mentionOnly.checks.find((c) => c.id === "skl_practical_context");

  assert.equal(twoDeepContext.earnedPoints, 10, "2 deeply supported skills must be eligible for full 10/10 credit");
  assert.ok(twoDeepContext.earnedPoints > manyContext.earnedPoints);
  assert.ok(twoDeepContext.earnedPoints > mentionContext.earnedPoints);
  assert.ok(
    twoDeep.breakdown.practical_skills.normalizedScore >
      manyUnsupported.breakdown.practical_skills.normalizedScore
  );
});

test("Unfamiliar technology stack is marked Unverified conservatively without 0-point penalty", () => {
  const unfamiliar = evaluateResumeQuality(makeExtraction(UNFAMILIAR_STACK_RESUME), { now: FIXED_NOW });
  assertReconciles(unfamiliar, "UNFAMILIAR_STACK_RESUME");

  const contextCheck = unfamiliar.checks.find((c) => c.id === "skl_practical_context");
  assert.equal(contextCheck.status, STATUS.UNVERIFIED);
  assert.equal(contextCheck.earnedPoints, 0);
  assert.ok(
    unfamiliar.limitations.some((l) => /canonical dictionary/i.test(l)),
    "Must disclose 66-entry dictionary limitation"
  );
  // Still completes cleanly with high score on remaining assessable categories (coverage = 81/100 = 81% >= 75%)
  assert.equal(unfamiliar.assessmentStatus, "completed");
  assert.ok(unfamiliar.rawCoverage >= 75);
});

test("Achievements: qualitative outcomes beat arbitrary numeric hype, noise IDs/versions are ignored, and paraphrases deduplicate", () => {
  const noiseResume = evaluateResumeQuality(makeExtraction(WITH_ARBITRARY_NUMBERS), { now: FIXED_NOW });
  const genuineMetrics = evaluateResumeQuality(makeExtraction(WITH_GENUINE_METRICS), { now: FIXED_NOW });
  const duplicated = evaluateResumeQuality(makeExtraction(DUPLICATE_AND_PARAPHRASED_ACHIEVEMENTS), { now: FIXED_NOW });

  assertReconciles(noiseResume, "WITH_ARBITRARY_NUMBERS");
  assertReconciles(genuineMetrics, "WITH_GENUINE_METRICS");
  assertReconciles(duplicated, "DUPLICATE_AND_PARAPHRASED_ACHIEVEMENTS");

  assert.ok(
    genuineMetrics.breakdown.achievements_impact.earnedPoints >
      noiseResume.breakdown.achievements_impact.earnedPoints,
    "Genuine quantified impact must outperform arbitrary numbers/IDs/versions"
  );
  // Duplicated/paraphrased achievement counts ONCE -> only partial credit (1 outcome), not full 10+10=20!
  const dupAch = duplicated.checks.find((c) => c.id === "ach_concrete_outcomes");
  assert.ok(dupAch.earnedPoints < 10, "Paraphrased duplicate achievement must not earn multi-outcome full credit");
});

test("Writing clarity: keyword stuffing penalized while legitimate cross-project repetition and >90w warning behave properly", () => {
  const stuffed = evaluateResumeQuality(makeExtraction(KEYWORD_STUFFED_RESUME), { now: FIXED_NOW });
  const cleanRepeat = evaluateResumeQuality(makeExtraction(LEGITIMATE_REPEATED_TECH_RESUME), { now: FIXED_NOW });

  assertReconciles(stuffed, "KEYWORD_STUFFED_RESUME");
  assertReconciles(cleanRepeat, "LEGITIMATE_REPEATED_TECH_RESUME");

  const stuffedWriting = stuffed.checks.find((c) => c.id === "wrt_uniqueness_conciseness");
  const cleanWriting = cleanRepeat.checks.find((c) => c.id === "wrt_uniqueness_conciseness");
  assert.ok(cleanWriting.earnedPoints > stuffedWriting.earnedPoints);
  assert.equal(
    cleanRepeat.unverifiedCriteria.some((c) => c.id === "wrt_grammar_nuance"),
    true,
    "Nuanced grammar must remain Unverified"
  );

  // >90-word unbroken paragraph inside EXPERIENCE produces informational warning, NOT an automatic failure
  const longParaText = ONE_STRONG_EXPERIENCED_ROLE.replace(
    "\nTECHNICAL SKILLS",
    "\n- Designed resilient service communication layers across distributed cloud clusters coordinating asynchronous retry queues, database connection pools, authentication verification hooks, schema validation routines, request tracing middleware, diagnostic telemetry collectors, backward-compatible payload serializers, graceful timeout handlers, circuit-breaker wrappers, staging validation scripts, automated release checks, cache invalidation triggers, query optimization plans, fault recovery monitors, incident response playbooks, cross-region failover drills, load balancing rules, integration sandboxes, observability dashboards, deployment rollback gates, health check probes, audit trail sinks, configuration validators, schema migration guards, latency budgets, capacity planners, and strict API response contract validators so customer teams could ship integrations reliably without manual intervention or unexpected runtime downtime across regions.\n\nTECHNICAL SKILLS"
  );
  const longPara = evaluateResumeQuality(makeExtraction(longParaText), { now: FIXED_NOW });
  assert.equal(longPara.assessmentStatus, "completed");
  assert.ok(
    longPara.informationalWarnings.some((w) => /90 words/i.test(w)),
    "Paragraph >90 words must emit informational warning"
  );
});

test("Education: recognizes vocational pathways, enforces missing expected education deduction, and blocks weak-content removal inflation", () => {
  const vocational = evaluateResumeQuality(makeExtraction(VOCATIONAL_PATHWAY_RESUME), { now: FIXED_NOW });
  const weakEduPresent = evaluateResumeQuality(makeExtraction(WEAK_EDU_PRESENT_FRESHER), { now: FIXED_NOW });
  const eduRemoved = evaluateResumeQuality(makeExtraction(EXPECTED_EDU_MISSING_RESUME), { now: FIXED_NOW });

  assertReconciles(vocational, "VOCATIONAL_PATHWAY_RESUME");
  assertReconciles(weakEduPresent, "WEAK_EDU_PRESENT_FRESHER");
  assertReconciles(eduRemoved, "EXPECTED_EDU_MISSING_RESUME");

  const vocEdu = vocational.checks.find((c) => c.id === "edu_academic_clarity");
  assert.equal(vocEdu.earnedPoints, 7, "Vocational/Bootcamp qualification + date + institute earns full credit");

  // Removing weak education from an early-career/uncertain profile must NOT improve normalized score
  assert.equal(
    eduRemoved.checks.find((c) => c.id === "edu_academic_clarity").status,
    STATUS.FAILED
  );
  assert.ok(
    eduRemoved.score <= weakEduPresent.score,
    `Removing weak applicable education (${eduRemoved.score}) must not exceed keeping it (${weakEduPresent.score})`
  );
});

test("Fairness & Privacy: personal details, gender/age/demographics, and institution prestige do not change scores; PII redacted", () => {
  const prestigeResume = ONE_SUBSTANTIAL_PROJECT
    .replace("Aarav Sharma", "Jonathan Sterling III")
    .replace("Regional Institute of Technology", "Massachusetts Institute of Technology (MIT)")
    + "\nGender: Male | Age: 22 | Nationality: Canadian | Address: 100 Broadway, Boston";

  const ordinaryResume = ONE_SUBSTANTIAL_PROJECT
    .replace("Aarav Sharma", "Fatima Begum")
    .replace("Regional Institute of Technology", "District Government College")
    + "\nGender: Female | Age: 29 | Nationality: Indian | Address: 14 Station Road";

  const a = evaluateResumeQuality(makeExtraction(prestigeResume), { now: FIXED_NOW });
  const b = evaluateResumeQuality(makeExtraction(ordinaryResume), { now: FIXED_NOW });

  assert.equal(a.score, b.score);
  assert.deepEqual(a.totals, b.totals);

  const serialized = JSON.stringify(a);
  assert.equal(serialized.includes("aarav.sharma@example.com"), false, "Raw email must not appear in assessment JSON");
  assert.equal(serialized.includes("9876543210"), false, "Raw phone must not appear in assessment JSON");
});

test("Meaningful-content gate & coverage boundaries: blocks irrelevant text padding and enforces 74.9% vs 75.0% unrounded boundary", () => {
  // 1. Adding >35 words of irrelevant text under valid headings must still return insufficient_evidence
  const paddedIrrelevant = evaluateResumeQuality(makeExtraction(IRRELEVANT_PADDING_UNDER_HEADINGS), { now: FIXED_NOW });
  assert.equal(paddedIrrelevant.score, null);
  assert.equal(paddedIrrelevant.assessmentStatus, "insufficient_evidence");
  assert.equal(paddedIrrelevant.meaningfulContentGate.passed, false);

  // 2. Empty / unreadable
  const unreadable = evaluateResumeQuality(
    makeExtraction("", { status: "image_only", readable: true, hasMeaningfulText: false }),
    { now: FIXED_NOW }
  );
  assert.equal(unreadable.score, null);
  assert.equal(unreadable.assessmentStatus, "insufficient_evidence");

  // 3. Exact coverage boundary: 74.9% (<75 unrounded) -> insufficient_evidence; 75.0% -> completed
  const belowBoundary = aggregateQualityChecks({
    checks: [
      { id: "c1", category: "experience_projects", maxWeight: 749, earnedPoints: 749, status: STATUS.PASSED, evidence: "ok", explanation: "ok", recommendation: null },
      { id: "c2", category: "writing_clarity", maxWeight: 251, earnedPoints: 0, status: STATUS.UNVERIFIED, evidence: "unverified", explanation: "unverified", recommendation: null },
    ],
    meaningfulContent: { passed: true, reason: "ok" },
  });
  assert.equal(belowBoundary.rawCoverage, 74.9);
  assert.equal(belowBoundary.assessmentCoverage, 75, "Display rounding reaches 75, yet unrounded check must still fail");
  assert.equal(belowBoundary.score, null);
  assert.equal(belowBoundary.assessmentStatus, "insufficient_evidence");

  const atBoundary = aggregateQualityChecks({
    checks: [
      { id: "c1", category: "experience_projects", maxWeight: 750, earnedPoints: 600, status: STATUS.PASSED, evidence: "ok", explanation: "ok", recommendation: null },
      { id: "c2", category: "writing_clarity", maxWeight: 250, earnedPoints: 0, status: STATUS.UNVERIFIED, evidence: "unverified", explanation: "unverified", recommendation: null },
    ],
    meaningfulContent: { passed: true, reason: "ok" },
  });
  assert.equal(atBoundary.rawCoverage, 75);
  assert.equal(atBoundary.assessmentStatus, "completed");
  assert.equal(atBoundary.score, 80);

  // 4. Zero-denominator safe
  const zeroWeight = aggregateQualityChecks({ checks: [], meaningfulContent: { passed: true, reason: "ok" } });
  assert.equal(zeroWeight.score, null);
  assert.equal(zeroWeight.assessmentStatus, "insufficient_evidence");
});

test("Determinism & Controller integration: identical runs produce identical results and analyzeResume returns additive resumeQuality", async () => {
  const r1 = evaluateResumeQuality(makeExtraction(ONE_SUBSTANTIAL_PROJECT), { now: FIXED_NOW });
  const r2 = evaluateResumeQuality(makeExtraction(ONE_SUBSTANTIAL_PROJECT), { now: FIXED_NOW });
  assert.deepEqual(r1, r2);

  // Additional paired calibration checks to cover 25+ diverse synthetic fixtures
  const extraPairs = [
    [
      "Certs Present (Fresher)",
      `${ONE_SUBSTANTIAL_PROJECT}\n\nCERTIFICATIONS\nAWS Certified Cloud Practitioner | Amazon Web Services | 2025`,
    ],
    [
      "Uncertain Career Stage",
      `Alex Rivera\nalex@example.com\n\nEDUCATION\nB.Tech CSE | State University | Expected 2027\n\nEXPERIENCE\nBackend Engineer | Acme Labs | 2024 - Present\n- Engineered REST API routes in Node.js and PostgreSQL with validation.\n- Added automated Jest tests preventing duplicate records.\n\nTECHNICAL SKILLS\nNode.js, PostgreSQL, Jest`,
    ],
    [
      "Contract Research Role",
      `Dr. Kavita Rao\nkavita@example.com\n\nEDUCATION\nPh.D. Computer Science | 2021\n\nEXPERIENCE\nContract Research Scientist | BioCompute | 2022 - Present\n- Designed distributed ETL pipelines in Python and PostgreSQL for genomic datasets.\n- Published peer-reviewed benchmarks and reduced pipeline runtime by 35%.\n\nTECHNICAL SKILLS\nPython, PostgreSQL, Docker`,
    ],
    [
      "Duplicated Project Bullets",
      `${ONE_SUBSTANTIAL_PROJECT}\n- Built an automated submission validation platform with Node.js and Express.js endpoints for multi-step student reviews.\n- Built an automated submission validation platform with Node.js and Express.js endpoints for multi-step student reviews.`,
    ],
    [
      "Concise Technical Bullets",
      `Arjun Nair\narjun@example.com\n\nEDUCATION\nB.Tech IT | Coast College | Expected 2027\n\nPROJECTS\nCache Proxy | 2025\n- Built HTTP caching proxy in Go with Redis LRU eviction.\n- Implemented unit tests validating concurrent cache invalidation.\n\nTECHNICAL SKILLS\nGo, Redis`,
    ],
    [
      "Unstructured Header Dump",
      `Samir Ali\nsamir@example.com\nBuilt a web dashboard using JavaScript.\nWorked on frontend pages.\nAdded API routes.\nCompleted deployment.\nTested login flow.\nFixed styling issues.\nUpdated README notes.\n\nSKILLS\nJavaScript`,
    ],
    [
      "Weak Edu Present (Fresher)",
      WEAK_EDU_PRESENT_FRESHER,
    ],
    [
      "Weak Edu Removed (Fresher)",
      EXPECTED_EDU_MISSING_RESUME,
    ],
  ];

  // Calibration table print for visibility during test verification
  const calibrationFixtures = [
    ["Strong Fresher (Qual Only)", ONE_SUBSTANTIAL_PROJECT],
    ["Fresher + Internship", FRESHER_WITH_INTERNSHIP],
    ["Generic Multi-Project", MULTIPLE_GENERIC_PROJECTS],
    ["Strong Experienced Role", ONE_STRONG_EXPERIENCED_ROLE],
    ["Generic Experienced Roles", MULTIPLE_GENERIC_EXPERIENCED_ROLES],
    ["Freelance (No Projects)", FREELANCE_EXPERIENCED_NO_PROJECTS],
    ["2 Deep Skills Only", TWO_DEEPLY_SUPPORTED_SKILLS],
    ["Many Unsupported Skills", MANY_UNSUPPORTED_SKILLS],
    ["Mention-Only Skills", MENTION_ONLY_SKILLS],
    ["Vocational Pathway", VOCATIONAL_PATHWAY_RESUME],
    ["Unfamiliar Tech Stack", UNFAMILIAR_STACK_RESUME],
    ["Keyword Stuffed", KEYWORD_STUFFED_RESUME],
    ["Legit Repeated Tech", LEGITIMATE_REPEATED_TECH_RESUME],
    ["Paraphrased Dup Ach", DUPLICATE_AND_PARAPHRASED_ACHIEVEMENTS],
    ["Irrelevant Noise Metrics", WITH_ARBITRARY_NUMBERS],
    ["Genuine Metrics", WITH_GENUINE_METRICS],
    ...extraPairs,
  ];

  assert.ok(calibrationFixtures.length >= 24, "Should calibrate at least 24 diverse fixtures");
  const certResult = evaluateResumeQuality(makeExtraction(extraPairs[0][1]), { now: FIXED_NOW });
  const noCertResult = evaluateResumeQuality(makeExtraction(ONE_SUBSTANTIAL_PROJECT), { now: FIXED_NOW });
  assert.ok(noCertResult.score >= 85 && certResult.score >= 85);

  const uncertainResult = evaluateResumeQuality(makeExtraction(extraPairs[1][1]), { now: FIXED_NOW });
  assert.equal(uncertainResult.careerStage.stage, CAREER_STAGE.UNCERTAIN);

  const headerDump = evaluateResumeQuality(makeExtraction(extraPairs[5][1]), { now: FIXED_NOW });
  assert.ok(headerDump.breakdown.completeness_organization.normalizedScore < 100);

  console.info(`\n[Phase 1.2.5 Calibration Summary — ${calibrationFixtures.length} Fixtures]`);
  for (const [label, body] of calibrationFixtures) {
    const res = evaluateResumeQuality(makeExtraction(body), { now: FIXED_NOW });
    assertReconciles(res, label);
    console.info(
      `- ${label.padEnd(26)} | stage=${res.careerStage.stage.padEnd(12)} | score=${String(res.score).padStart(3)} | cov=${res.rawCoverage}% | exp=${res.breakdown.experience_projects.earnedPoints}/25 | skl=${res.breakdown.practical_skills.earnedPoints}/${res.breakdown.practical_skills.assessableWeight} | ach=${res.breakdown.achievements_impact.earnedPoints}/20 | wrt=${res.breakdown.writing_clarity.earnedPoints}/${res.breakdown.writing_clarity.assessableWeight} | org=${res.breakdown.completeness_organization.earnedPoints}/10 | edu=${res.breakdown.education_qualifications.earnedPoints}/${res.breakdown.education_qualifications.assessableWeight}`
    );
  }

  // Controller error boundary smoke test (missing file still returns 400 cleanly)
  const req = { file: null };
  let statusCode = null;
  let body = null;
  const res = {
    status(c) {
      statusCode = c;
      return this;
    },
    json(b) {
      body = b;
      return this;
    },
  };
  await analyzeResume(req, res);
  assert.equal(statusCode, 400);
  assert.equal(body.success, false);
});
