const test = require("node:test");
const assert = require("node:assert/strict");
const bcrypt = require("bcryptjs");

const User = require("../src/models/User");
const authController = require("../src/controllers/authController");
const emailService = require("../src/services/emailService");
const { evaluateATSCompatibility } = require("../src/services/ats/atsCompatibilityEngine");
const { evaluateResumeQuality } = require("../src/services/resumeQuality/resumeQualityEngine");
const { evaluateJobMatch } = require("../src/services/jobMatch/jobMatchEngine");
const { generateFallbackResumeFeedback, generateFallbackJobMatchFeedback } = require("../src/services/ai/fallbackService");
const { computeScoreTransparency } = require("../src/utils/scoreTransparencyUtils");
const { generateResumeFeedbackInternal } = require("../src/controllers/resumeController");
const { signStructuredFactsToken } = require("../src/utils/structuredFactsUtils");

const FIXED_NOW = new Date("2026-12-17T12:00:00Z");

const createMockRes = () => ({
  statusCode: 200,
  body: null,
  status(code) {
    this.statusCode = code;
    return this;
  },
  json(payload) {
    this.body = payload;
    return this;
  },
});

// ============================================================================
// 1. BUG-41 — AUTHENTICATION INPUT VALIDATION, BCRYPT 72-BYTE GUARD & LOG HYGIENE
// ============================================================================
test("BUG-41: register/login/changePassword reject non-strings, enforce bcrypt 72-byte ceiling, preserve spaces & sanitize logs", async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "phase128d_test_secret_key_value_123456";

  const userStore = new Map();
  const origFindOne = User.findOne;
  const origCreate = User.create;
  const origFindById = User.findById;
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const origDeleteOne = User.deleteOne;
  const origConsoleError = console.error;
  const loggedLines = [];

  emailService.setEmailTransportOverride({
    sendMail: async () => ({ messageId: "phase128d-test-msg" }),
  });

  console.error = (...args) => loggedLines.push(args.map(String).join(" "));

  User.findOne = async (query) => {
    for (const u of userStore.values()) {
      if (query.email && u.email === query.email) return u;
    }
    return null;
  };
  User.create = async (doc) => {
    const id = `507f1f77bcf86cd7994390${userStore.size + 10}`;
    const u = {
      _id: id,
      ...doc,
      profile: { skills: [] },
      save: async () => u,
    };
    userStore.set(id, u);
    return u;
  };
  User.findById = async (id) => userStore.get(String(id)) || null;
  User.findOneAndUpdate = async (filter, update) => {
    for (const u of userStore.values()) {
      if (filter._id && String(u._id) !== String(filter._id)) continue;
      Object.assign(u, update.$set || {});
      return u;
    }
    return null;
  };
  User.deleteOne = async (filter) => {
    for (const [k, u] of userStore.entries()) {
      if (filter._id && String(u._id) === String(filter._id)) {
        userStore.delete(k);
        return { deletedCount: 1 };
      }
    }
    return { deletedCount: 0 };
  };

  try {
    // A. Reject non-string injection payloads with 400
    for (const badPayload of [
      null,
      [],
      { name: "Alice", email: { $ne: "" }, password: "Password123!" },
      { name: ["Alice"], email: "alice@example.com", password: "Password123!" },
      { name: "Alice", email: "alice@example.com", password: { $gt: "" } },
      { name: "Alice", email: "not-an-email", password: "Password123!" },
      { name: "   ", email: "alice@example.com", password: "Password123!" },
      { name: "Alice", email: "alice@example.com", password: "12345" }, // < 6 chars
      { name: "Alice", email: "alice@example.com", password: "A".repeat(73) }, // > 72 bytes bcrypt limit
      { name: "Alice", email: "alice@example.com", password: "🔒".repeat(19) }, // > 72 UTF-8 bytes
    ]) {
      const res = createMockRes();
      await authController.register({ body: badPayload }, res);
      assert.equal(res.statusCode, 400, `Expected 400 for register payload: ${JSON.stringify(badPayload)}`);
    }

    // B. Register with deliberate leading/trailing space password (must NOT trim password & no JWT before verification)
    const spacedPassword = "  PassPhrase 42!  ";
    const regOk = createMockRes();
    await authController.register(
      { body: { name: "  Alice Dev  ", email: "  Alice.Dev@Example.com ", password: spacedPassword } },
      regOk
    );
    assert.equal(regOk.statusCode, 202);
    assert.equal(regOk.body.requiresVerification, true);
    assert.equal(regOk.body.token, undefined);

    const aliceUser = Array.from(userStore.values()).find((u) => u.email === "alice.dev@example.com");
    assert.ok(aliceUser);
    assert.equal(aliceUser.name, "Alice Dev");
    assert.equal(aliceUser.emailVerified, false);

    // Duplicate email -> anti-enumeration generic 202 (does not replace stored password or disclose registration)
    const regDup = createMockRes();
    await authController.register(
      { body: { name: "Alice 2", email: "alice.dev@example.com", password: "AnotherPassword123" } },
      regDup
    );
    assert.equal(regDup.statusCode, 202);
    assert.equal(regDup.body.message, regOk.body.message);

    // Mark Alice verified so login credential checks run cleanly
    aliceUser.emailVerified = true;

    // C. Login preserves exact password (trimmed variant must FAIL 401; exact spaced password succeeds 200)
    const loginTrimmed = createMockRes();
    await authController.login(
      { body: { email: "ALICE.DEV@example.com", password: spacedPassword.trim() } },
      loginTrimmed
    );
    assert.equal(loginTrimmed.statusCode, 401);
    assert.equal(loginTrimmed.body.message, "Invalid email or password");

    const loginUnknown = createMockRes();
    await authController.login(
      { body: { email: "nobody@example.com", password: "SomePassword123!" } },
      loginUnknown
    );
    assert.equal(loginUnknown.statusCode, 401);
    // Unified error message avoids enumerating whether email exists
    assert.equal(loginUnknown.body.message, loginTrimmed.body.message);

    const loginExact = createMockRes();
    await authController.login(
      { body: { email: "alice.dev@example.com", password: spacedPassword } },
      loginExact
    );
    assert.equal(loginExact.statusCode, 200);
    assert.ok(loginExact.body.token);

    // D. Change password enforces 72-byte bcrypt limit too & rejects non-strings
    const uid = aliceUser._id;
    const chgOver72 = createMockRes();
    await authController.changePassword(
      { user: { _id: uid }, body: { currentPassword: spacedPassword, newPassword: "B".repeat(73) } },
      chgOver72
    );
    assert.equal(chgOver72.statusCode, 400);

    // E. DB error inside register logs sanitized type only — never password/email/raw error payload
    User.findOne = async () => {
      const err = new Error("LeakCheck secret_pwd_value alice.dev@example.com");
      err.name = "MongoNetworkError";
      throw err;
    };
    const errRes = createMockRes();
    await authController.register(
      { body: { name: "Bob", email: "bob.private@example.com", password: "secret_pwd_value" } },
      errRes
    );
    assert.equal(errRes.statusCode, 500);
    const joinedLogs = loggedLines.join("\n");
    assert.equal(joinedLogs.includes("secret_pwd_value"), false);
    assert.equal(joinedLogs.includes("bob.private@example.com"), false);
    assert.ok(joinedLogs.includes("MongoNetworkError"));
  } finally {
    emailService.resetEmailTransportOverride();
    User.findOne = origFindOne;
    User.create = origCreate;
    User.findById = origFindById;
    User.findOneAndUpdate = origFindOneAndUpdate;
    User.deleteOne = origDeleteOne;
    console.error = origConsoleError;
  }
});

// ============================================================================
// 2. PHASE 1.2.8D — PROVIDER-INDEPENDENCE & FROZEN SCORING ACCEPTANCE INVARIANTS
// ============================================================================
test("Scoring Acceptance: deterministic scores are identical regardless of Gemini, Groq, or fallback feedback", async () => {
  process.env.JWT_SECRET = process.env.JWT_SECRET || "phase128d_test_secret_key_value_123456";

  const resumeText = `
Nikhil Verma
nikhil.verma@example.com | +91-9876543210
https://linkedin.com/in/nikhil-verma | https://github.com/nikhil-verma

EDUCATION
B.Tech in Computer Science and Engineering — State Institute | Expected May 2027
M.A. in History — Open University | Completed May 2024

SKILLS
JavaScript, Node.js, Express.js, PostgreSQL, Docker, Git

PROJECTS
Service Hub | https://github.com/nikhil-verma/service-hub (Jan 2026 - Present)
- Built REST APIs with Express.js and PostgreSQL schemas with JWT authentication middleware.
- Implemented automated integration tests using Node test runner, catching regression issues before merge.
`;

  const jdStrictlyCompletedCS = `
Required Qualifications:
- Must have already graduated with a Bachelor's degree in Computer Science
- JavaScript, Node.js, PostgreSQL
Preferred Qualifications:
- Docker
Responsibilities:
- Build backend REST APIs
- Implement JWT authentication
`;

  const extraction = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    text: resumeText,
    pages: [resumeText],
    totalPages: 1,
    info: { PDFFormatVersion: "1.4", IsAcroFormPresent: false, IsXFAPresent: false },
    pageInfos: [{ pageNumber: 1, width: 612, height: 792, links: [] }],
    links: [
      "https://linkedin.com/in/nikhil-verma",
      "https://github.com/nikhil-verma",
      "https://github.com/nikhil-verma/service-hub",
    ],
    tablesDetectedCount: 0,
    tableCheckRan: false,
  };

  // Run deterministic engines directly twice -> exact parity
  const ats1 = evaluateATSCompatibility(extraction, { now: FIXED_NOW });
  const rq1 = evaluateResumeQuality(extraction, { now: FIXED_NOW });
  const jm1 = evaluateJobMatch(extraction, jdStrictlyCompletedCS, { now: FIXED_NOW });

  assert.equal(ats1.version, "ats-compatibility-v1.4.1");
  assert.equal(rq1.version, "resume-quality-v1.4.0");
  assert.equal(jm1.version, "job-match-v1.4.0");

  // Multi-degree check: Completed MA History (incompatible discipline) + Expected B.Tech CS (not graduated yet)
  // vs strict "Must have already graduated with Bachelor's in CS" -> Does not meet stated requirements!
  assert.equal(jm1.eligibility.status, "Does not meet stated requirements");

  // AI provider independence: run generateResumeFeedbackInternal with Gemini, Groq, and total provider failure (fallback)
  const structuredFacts = {
    emailStatus: "present",
    phoneStatus: "present",
    linkExtractionStatus: "extracted",
    linkedInProfileStatus: "present",
    gitHubProfileStatus: "present",
    projectRepositoryCount: 1,
    certificationLinkCount: 0,
    plainTextLinkCount: 3,
    annotationOnlyLinkCount: 0,
    totalUniqueLinks: 3,
  };
  const validFeedbackPayload = JSON.stringify({
    summary: "Strong backend API foundation.",
    strengths: ["Demonstrated REST API implementation in Node.js and Express.js."],
    weaknesses: ["Consider adding database query latency benchmarks if measured."],
    missingSkills: ["TypeScript"],
    suggestions: ["Expand Service Hub test coverage details."],
  });

  const runWithProviderMode = async (mode) =>
    generateResumeFeedbackInternal({
      resumeText,
      detectedSkills: ["JavaScript", "Node.js", "Express.js", "PostgreSQL", "Docker", "Git"],
      profileTrack: "fresher",
      structuredFacts,
      providers: {
        gemini: async () => {
          if (mode === "gemini") return validFeedbackPayload;
          throw Object.assign(new Error("Gemini unavailable"), { status: 503 });
        },
        groq: async () => {
          if (mode === "groq") return validFeedbackPayload;
          throw Object.assign(new Error("Groq unavailable"), { status: 503 });
        },
      },
    });

  const fbGemini = await runWithProviderMode("gemini");
  const fbGroq = await runWithProviderMode("groq");
  const fbFallback = await runWithProviderMode("fallback");

  assert.equal(fbGemini.isFallback, false);
  assert.equal(fbGroq.isFallback, false);
  assert.equal(fbFallback.isFallback, true);
  assert.ok(signStructuredFactsToken({ facts: structuredFacts, userId: "u_acc_1", resumeText }));
  // LinkedIn/GitHub present in structuredFacts -> fallback/AI MUST NOT claim profile links are missing
  assert.equal(
    fbFallback.weaknesses.some((w) => /missing\s+(?:linkedin|github)/i.test(w)),
    false
  );

  // Confirm deterministic scores re-evaluated cleanly remain untouched across runs
  assert.deepEqual(evaluateATSCompatibility(extraction, { now: FIXED_NOW }), ats1);
  assert.deepEqual(evaluateResumeQuality(extraction, { now: FIXED_NOW }), rq1);
  assert.deepEqual(evaluateJobMatch(extraction, jdStrictlyCompletedCS, { now: FIXED_NOW }), jm1);

  // Invalid score transparency inputs never coerce to zero
  const badTransparency = computeScoreTransparency({
    earnedPoints: null,
    assessableWeight: 80,
    applicableWeight: 100,
  });
  assert.equal(badTransparency.score, null);
  assert.equal(badTransparency.totals.confirmedEarnedPoints, null);
});
