const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const Application = require("../src/models/Application");
const {
  createApplication,
  updateApplication,
  deleteApplication,
  parseStrictCalendarDate,
} = require("../src/controllers/applicationController");
const { resolveCorsConfig } = require("../src/config/corsConfig");
const { createApp } = require("../src/app");
const { computeScoreTransparency } = require("../src/utils/scoreTransparencyUtils");
const { evaluateJobMatch } = require("../src/services/jobMatch/jobMatchEngine");
const { ELIGIBILITY_STATUS, REQ_STATUS } = require("../src/services/jobMatch/jobMatchConfig");
const { evaluateResumeQuality } = require("../src/services/resumeQuality/resumeQualityEngine");
const { evaluateATSCompatibility } = require("../src/services/ats/atsCompatibilityEngine");
const { extractPdfData } = require("../src/services/ats/pdfExtractionService");
const { buildBinaryPdf } = (() => {
  // Lightweight inline binary PDF builder for Parse Readiness calibration verification
  const escapePdfStr = (s) =>
    String(s || "").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  return {
    buildBinaryPdf: (streams = []) => {
      const objects = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
      const add = (b) => {
        objects.push(b);
        return objects.length;
      };
      const pageRefs = [];
      for (const ops of streams) {
        const cId = add(`<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`);
        const pId = add(
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cId} 0 R >>`
        );
        pageRefs.push(`${pId} 0 R`);
      }
      objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
      objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pageRefs.length} >>`;
      let out = "%PDF-1.4\n";
      const offs = [0];
      for (let i = 0; i < objects.length; i++) {
        offs.push(Buffer.byteLength(out));
        out += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
      }
      const xref = Buffer.byteLength(out);
      out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offs.length; i++) {
        out += `${String(offs[i]).padStart(10, "0")} 00000 n \n`;
      }
      out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
      return Buffer.from(out, "utf8");
    },
  };
})();

const FIXED_NOW = new Date("2026-12-17T12:00:00Z");

const createMockRes = () => {
  const res = {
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
  };
  return res;
};

// ============================================================================
// 1. BUG-37 — APPLICATION CREATE/UPDATE/DELETE MASS-ASSIGNMENT & AUTHZ SECURITY
// ============================================================================
test("BUG-37: Application create/update enforce allowlist, reject operators/protected fields/impossible dates & preserve isolation", async () => {
  const USER_A = "507f1f77bcf86cd799439011";
  const USER_B = "507f1f77bcf86cd799439022";
  const APP_ID = "507f1f77bcf86cd799439099";

  const dbStore = new Map([
    [
      APP_ID,
      {
        _id: APP_ID,
        user: USER_A,
        company: "Acme Corp",
        role: "Backend Engineer",
        status: "Applied",
        notes: "Initial referral",
        appliedDate: new Date("2026-12-01T00:00:00.000Z"),
        interviewDate: null,
        deadline: null,
      },
    ],
  ]);

  const origCreate = Application.create;
  const origFindOneAndUpdate = Application.findOneAndUpdate;
  const origFindOneAndDelete = Application.findOneAndDelete;

  let updateCalls = 0;

  Application.create = async (doc) => {
    const created = {
      _id: "507f1f77bcf86cd799439088",
      ...doc,
    };
    dbStore.set(created._id, created);
    return created;
  };

  Application.findOneAndUpdate = async (filter, updatePayload, opts) => {
    updateCalls += 1;
    assert.ok(opts?.runValidators, "runValidators must remain enabled");
    assert.ok(updatePayload && "$set" in updatePayload && !("$setOnInsert" in updatePayload));
    const existing = dbStore.get(String(filter._id));
    if (!existing || String(existing.user) !== String(filter.user)) {
      return null;
    }
    const updated = { ...existing, ...updatePayload.$set };
    dbStore.set(String(filter._id), updated);
    return updated;
  };

  Application.findOneAndDelete = async (filter) => {
    const existing = dbStore.get(String(filter._id));
    if (!existing || String(existing.user) !== String(filter.user)) {
      return null;
    }
    dbStore.delete(String(filter._id));
    return existing;
  };

  try {
    // A. Reject impossible calendar dates directly
    assert.equal(parseStrictCalendarDate("2026-02-30"), null);
    assert.equal(parseStrictCalendarDate("2026-04-31"), null);
    assert.ok(parseStrictCalendarDate("2026-12-17") instanceof Date);

    // B. Create: rejects protected user override, unknown fields, operators, and nested objects
    for (const badBody of [
      { company: "SafeCo", role: "Dev", user: USER_B },
      { company: "SafeCo", role: "Dev", _id: "507f1f77bcf86cd799439077" },
      { company: "SafeCo", role: "Dev", createdAt: "2020-01-01" },
      { company: "SafeCo", role: "Dev", $set: { user: USER_B } },
      { company: "SafeCo", role: "Dev", notes: { injected: true } },
      { company: "SafeCo", role: "Dev", isAdmin: true },
      { company: "SafeCo", role: "Dev", deadline: "2026-02-30" },
    ]) {
      const res = createMockRes();
      await createApplication({ body: badBody, user: { _id: USER_A } }, res);
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.success, false);
    }

    // Valid create succeeds and leaves server user untouched
    {
      const res = createMockRes();
      await createApplication(
        {
          body: {
            company: "  Orbit Labs ",
            role: " Software Engineer ",
            status: "Screening",
            appliedDate: "",
            interviewDate: "2026-12-20T10:30",
            notes: "Phone screen booked",
          },
          user: { _id: USER_A },
        },
        res
      );
      assert.equal(res.statusCode, 201);
      assert.equal(res.body.application.company, "Orbit Labs");
      assert.equal(res.body.application.user, USER_A);
    }

    // C. Update: valid editable fields & nullable date clearing work cleanly
    {
      const res = createMockRes();
      await updateApplication(
        {
          params: { id: APP_ID },
          user: { _id: USER_A },
          body: {
            company: "Acme Systems",
            status: "Interview",
            interviewDate: "2026-12-22T14:00",
            deadline: null,
            notes: "Technical round scheduled",
          },
        },
        res
      );
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.application.company, "Acme Systems");
      assert.equal(res.body.application.status, "Interview");
      assert.equal(res.body.application.user, USER_A);
    }

    const snapshotBeforeAttacks = JSON.stringify(dbStore.get(APP_ID));
    const callsBeforeAttacks = updateCalls;

    // D. Update attacks must reject 400 WITHOUT touching DB
    for (const maliciousUpdate of [
      { user: USER_B },
      { _id: "507f1f77bcf86cd799439000" },
      { createdAt: "2020-01-01" },
      { updatedAt: "2020-01-01" },
      { $set: { user: USER_B } },
      { company: { $ne: null } },
      { notes: { nested: "bad" } },
      { unknownField: "value" },
      { status: "Hired" },
      { company: "   " },
      { role: "" },
      { appliedDate: null },
      { appliedDate: "" },
      { deadline: "2026-02-30" },
      {},
    ]) {
      const res = createMockRes();
      await updateApplication(
        { params: { id: APP_ID }, user: { _id: USER_A }, body: maliciousUpdate },
        res
      );
      assert.equal(res.statusCode, 400, `Expected 400 for ${JSON.stringify(maliciousUpdate)}`);
    }

    // E. Invalid ObjectId must return 400 before DB query
    {
      const res = createMockRes();
      await updateApplication(
        { params: { id: "not-a-valid-objectid" }, user: { _id: USER_A }, body: { status: "Offer" } },
        res
      );
      assert.equal(res.statusCode, 400);

      const delBad = createMockRes();
      await deleteApplication({ params: { id: "12345" }, user: { _id: USER_A } }, delBad);
      assert.equal(delBad.statusCode, 400);
    }

    assert.equal(updateCalls, callsBeforeAttacks, "Rejected updates must not invoke findOneAndUpdate");
    assert.equal(JSON.stringify(dbStore.get(APP_ID)), snapshotBeforeAttacks, "Rejected updates must leave DB record untouched");

    // F. Cross-user update returns 404 and leaves USER_A's application intact
    {
      const res = createMockRes();
      await updateApplication(
        { params: { id: APP_ID }, user: { _id: USER_B }, body: { status: "Offer" } },
        res
      );
      assert.equal(res.statusCode, 404);
      assert.equal(dbStore.get(APP_ID).status, "Interview");
      assert.equal(dbStore.get(APP_ID).user, USER_A);
    }
  } finally {
    Application.create = origCreate;
    Application.findOneAndUpdate = origFindOneAndUpdate;
    Application.findOneAndDelete = origFindOneAndDelete;
  }
});

// ============================================================================
// 2. BUG-36 — ENVIRONMENT-CONFIGURABLE CORS & PREFLIGHT SECURITY
// ============================================================================
test("BUG-36: Strict CORS allowlist enforces dev defaults, production fail-closed, custom headers (x-timezone) & no origin reflection", async () => {
  // Config unit checks
  const devCfg = resolveCorsConfig({ NODE_ENV: "development" });
  assert.deepEqual(devCfg.allowedOrigins, [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
  ]);

  // Production missing -> fail closed
  const prodMissing = resolveCorsConfig({ NODE_ENV: "production" });
  assert.deepEqual(prodMissing.allowedOrigins, []);
  assert.ok(prodMissing.diagnostic && /fail-closed/i.test(prodMissing.diagnostic));

  // Reject wildcard, embedded creds, paths, queries, fragments without silent normalization
  for (const badEnvVal of [
    "*",
    "https://*",
    "https://user:pass@app.example.com",
    "https://app.example.com/subpath",
    "https://app.example.com?foo=bar",
    "https://app.example.com#frag",
    "ftp://files.example.com",
    "https://app.example.com/",
  ]) {
    const prodBad = resolveCorsConfig({
      NODE_ENV: "production",
      CORS_ALLOWED_ORIGINS: badEnvVal,
    });
    assert.deepEqual(prodBad.allowedOrigins, [], `Production must fail closed for ${badEnvVal}`);
  }

  // Real HTTP preflight & GET behavior on Express app with production allowlist
  const prodApp = createApp({
    env: {
      NODE_ENV: "production",
      CORS_ALLOWED_ORIGINS: "https://app.example.com,https://staging.example.com",
    },
    silentDiagnostics: true,
  });

  const server = http.createServer(prodApp);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Preflight OPTIONS from allowed origin with custom x-timezone header
    const preflightAllowed = await fetch(`${baseUrl}/api/ai/career`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://app.example.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,authorization,x-timezone",
      },
    });
    assert.equal(preflightAllowed.status, 204);
    assert.equal(preflightAllowed.headers.get("access-control-allow-origin"), "https://app.example.com");
    assert.equal(preflightAllowed.headers.get("access-control-allow-credentials"), "true");
    assert.match(preflightAllowed.headers.get("access-control-allow-headers") || "", /x-timezone/i);

    // 2. Credentialed GET from disallowed origin -> no ACAO reflection
    const disallowedResp = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: "https://evil.example.com" },
    });
    assert.equal(disallowedResp.headers.get("access-control-allow-origin"), null);

    // 3. Request without Origin header (server-to-server / curl health check) passes cleanly
    const noOriginResp = await fetch(`${baseUrl}/api/health`);
    assert.equal(noOriginResp.status, 200);
    const healthJson = await noOriginResp.json();
    assert.equal(healthJson.success, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ============================================================================
// 3. BUG-38 — STRICT FINITE-NUMBER SCORE TRANSPARENCY VALIDATION
// ============================================================================
test("BUG-38: Rejects null, undefined, NaN, Infinity, strings, booleans, arrays & objects without coercing to 0", () => {
  for (const invalidVal of [null, undefined, Number.NaN, Infinity, -Infinity, "", "90", true, false, [], [5], {}]) {
    const r = computeScoreTransparency({
      earnedPoints: invalidVal,
      assessableWeight: 92,
      applicableWeight: 100,
    });
    assert.equal(r.invariantValid, false, `Expected invalid for earnedPoints=${String(invalidVal)}`);
    assert.equal(r.score, null);
    assert.equal(r.scoreRange, null);
    assert.equal(r.assessmentStatus, "insufficient_evidence");
    assert.equal(r.totals.confirmedEarnedPoints, null);
    assert.equal(r.totals.applicableWeight, null);
  }

  // Legitimate 0 remains valid
  const zeroOk = computeScoreTransparency({
    earnedPoints: 0,
    assessableWeight: 100,
    applicableWeight: 100,
  });
  assert.equal(zeroOk.invariantValid, true);
  assert.equal(zeroOk.score, 0);
  assert.equal(zeroOk.scoreRange.isExact, true);
  assert.equal(zeroOk.scoreRange.displayText, "0");

  // Floating point noise within 1e-6 tolerance succeeds while gross violations fail
  const epsOk = computeScoreTransparency({
    earnedPoints: 50.0000005,
    assessableWeight: 50,
    applicableWeight: 50,
  });
  assert.equal(epsOk.invariantValid, true);
  assert.equal(epsOk.score, 100);

  const grossFail = computeScoreTransparency({
    earnedPoints: 51,
    assessableWeight: 50,
    applicableWeight: 100,
  });
  assert.equal(grossFail.invariantValid, false);
  assert.equal(grossFail.score, null);
});

// ============================================================================
// 4. BUG-35 — MANDATORY DEGREE ELIGIBILITY & MULTI-DEGREE ISOLATION
// ============================================================================
test("BUG-35: Separates mandatory degree eligibility across incompatible fields, related fields, multi-degree entries & preferred degrees", () => {
  const jdMandatoryCS = `
Required Qualifications:
- Completed Bachelor's degree in Computer Science
- JavaScript, Node.js
`;
  const jdCSOrRelated = `
Required Qualifications:
- Bachelor's degree in Computer Science or related field
- JavaScript, Node.js
`;
  const jdEquiv4Yrs = `
Required Qualifications:
- Bachelor's degree in Computer Science or 4+ years equivalent practical experience
- Node.js
`;
  const jdEquivUndefined = `
Required Qualifications:
- Bachelor's degree in Computer Science or equivalent practical experience
- Node.js
`;
  const jdPreferredCS = `
Required Skills:
- JavaScript, Node.js
Preferred Qualifications:
- Bachelor's degree in Computer Science is preferred
`;

  const makeResume = (eduBlock, expBlock = "") => `
Jordan Ray | jordan@example.com
EDUCATION
${eduBlock}
${expBlock}
SKILLS
JavaScript, Node.js
PROJECTS
API Service | Jan 2025 - Dec 2025
- Built REST APIs with Node.js and PostgreSQL validation middleware.
`;

  // 1. Exact reproduction: BA in History vs mandatory CS -> Does not meet stated requirements
  const baHistory = makeResume("Bachelor of Arts in History | State University | May 2024");
  const rHistory = evaluateJobMatch(baHistory, jdMandatoryCS, { now: FIXED_NOW });
  assert.equal(rHistory.eligibility.status, ELIGIBILITY_STATUS.DOES_NOT_MEET);

  // 2. Ambiguous omitted discipline ("Bachelor's degree") -> Insufficient evidence
  const omittedField = makeResume("Bachelor's degree | State University | May 2024");
  const rOmitted = evaluateJobMatch(omittedField, jdMandatoryCS, { now: FIXED_NOW });
  assert.equal(rOmitted.eligibility.status, ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE);

  // 3. Related IT discipline:
  //    - Accepted when JD explicitly states "or related field"
  //    - NOT silently assumed equivalent when JD strictly requires CS only
  const btechIT = makeResume("B.Tech in Information Technology | City Institute | May 2024");
  const rITStrict = evaluateJobMatch(btechIT, jdMandatoryCS, { now: FIXED_NOW });
  assert.equal(rITStrict.eligibility.status, ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE);

  const rITRelated = evaluateJobMatch(btechIT, jdCSOrRelated, { now: FIXED_NOW });
  assert.equal(rITRelated.eligibility.status, ELIGIBILITY_STATUS.MEETS);

  // 4. Multi-degree isolation:
  //    Completed Mechanical (2023) + Expected M.Tech CS (2027) must NOT conflate into Completed CS!
  const mixedTwoDegrees = makeResume(
    "M.Tech in Computer Science | Tech Institute | Expected May 2027\nB.Tech in Mechanical Engineering | State U | May 2023"
  );
  const rMixed = evaluateJobMatch(mixedTwoDegrees, jdMandatoryCS, { now: FIXED_NOW });
  assert.equal(rMixed.eligibility.status, ELIGIBILITY_STATUS.DOES_NOT_MEET);

  // Completed M.Sc in CS (2025) + B.A. History (2022) DOES satisfy completed CS degree!
  const higherCSPlusBA = makeResume(
    "M.Sc in Computer Science | Tech U | May 2025\nB.A. in History | Arts College | May 2022"
  );
  const rHigherCS = evaluateJobMatch(higherCSPlusBA, jdMandatoryCS, { now: FIXED_NOW });
  assert.equal(rHigherCS.eligibility.status, ELIGIBILITY_STATUS.MEETS);

  // 5. Alternative equivalent experience: undefined -> Insufficient evidence; explicit 4+ yrs met -> Meets
  assert.equal(
    evaluateJobMatch(baHistory, jdEquivUndefined, { now: FIXED_NOW }).eligibility.status,
    ELIGIBILITY_STATUS.INSUFFICIENT_EVIDENCE
  );

  const baWith5YrsExp = makeResume(
    "Bachelor of Arts in History | State U | May 2019",
    "EXPERIENCE\nBackend Engineer | CoreSystems | Jan 2020 - Dec 2025\n- Built Node.js and JavaScript APIs."
  );
  assert.equal(
    evaluateJobMatch(baWith5YrsExp, jdEquiv4Yrs, { now: FIXED_NOW }).eligibility.status,
    ELIGIBILITY_STATUS.MEETS
  );

  // 6. Preferred degree mismatch must NOT cause mandatory eligibility failure
  const rPreferredOnly = evaluateJobMatch(baHistory, jdPreferredCS, { now: FIXED_NOW });
  assert.notEqual(rPreferredOnly.eligibility.status, ELIGIBILITY_STATUS.DOES_NOT_MEET);
});

// ============================================================================
// 5. BUG-39 — KEYWORD-STUFFING RESISTANCE & RESUME QUALITY PAIRED CALIBRATION
// ============================================================================
test("BUG-39: Keyword stuffing cannot inflate practical skill evidence while preserving legitimate tech stacks & .js names", () => {
  const makeExt = (text) => ({
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    text,
    pages: [text],
    totalPages: 1,
    info: {},
    pageInfos: [],
    links: [],
  });

  const makeResume = (projectsBlock, skillsLine = "React.js, Node.js, Express.js, Next.js, PostgreSQL, Docker, AWS") => makeExt(`
Morgan Patel | morgan@example.com
EDUCATION
B.Tech CS | Metro Institute | Expected 2027
PROJECTS
${projectsBlock}
SKILLS
Technical: ${skillsLine}
`);

  // Paired A: generic bullets with 0 project tech keywords -> baseline 5/20
  const genericOnly = evaluateResumeQuality(
    makeResume(`
Task Tracker Web Application
- Built the user interface components and navigation screens for daily task management.
- Created backend server routes and form handlers for saving user items reliably.
- Worked on database tables, user sessions, and basic page styling across screens.
- Tested the application workflows manually and fixed layout issues reported in testing.
`),
    { now: FIXED_NOW }
  );

  // Paired B: keyword-stuffed bullets + tech stack without substantive contribution -> MUST NOT beat generic (stays <= 5/20)
  const keywordStuffed = evaluateResumeQuality(
    makeResume(`
Task Tracker App
- Tech stack: React.js, Node.js, Express.js, Next.js, PostgreSQL, Redis, Docker, Kubernetes, AWS.
- JavaScript TypeScript Python Java Go Rust C++ PostgreSQL MongoDB Redis.
- Auth, CRUD, UI, API, SQL, NoSQL, Agile, Scrum.
`),
    { now: FIXED_NOW }
  );

  // Paired C: verb + concrete artifact followed by separate sentence dumping unrelated tools (MUST NOT elevate dumped tools)
  const verbPlusDumpedTail = evaluateResumeQuality(
    makeResume(`
Auth API Service
- Implemented JWT authentication middleware for Node.js endpoints. Python Java Go Docker AWS Kubernetes Rust Ruby
`),
    { now: FIXED_NOW }
  );

  // Paired D: substantive project with legitimate Tech stack + detailed bullets with .js, decimals, versions
  const detailedReal = evaluateResumeQuality(
    makeResume(`
Distributed Task Board (v2.4.5)
Node.js, Express.js, Next.js, PostgreSQL, Redis
- Designed cursor pagination and composite indexing in PostgreSQL instead of offset scans, keeping p95 latency at 12.5ms across large boards.
- Implemented Express.js and Next.js authentication middleware with JWT verification, blocking unauthorized workspace mutations at the API boundary.
- Integrated Redis event streams (e.g. optimistic board updates) without polling overhead.
`),
    { now: FIXED_NOW }
  );

  const pracScore = (rep) => rep.breakdown.practical_skills.earnedPoints;
  assert.equal(pracScore(genericOnly), 5);
  assert.equal(pracScore(keywordStuffed), 5, "Keyword stuffing without real sentences must earn 0 context/alignment bonus");
  assert.ok(pracScore(verbPlusDumpedTail) < pracScore(detailedReal));
  assert.ok(pracScore(detailedReal) >= 17);
  assert.ok(detailedReal.score > keywordStuffed.score);
  assert.ok(detailedReal.score > genericOnly.score);

  // Detailed bullet should credit Node.js, Express.js, Next.js, PostgreSQL cleanly (preserve .js & decimals!)
  const sklEv = detailedReal.checks.find((c) => c.id === "skl_practical_context").evidence;
  assert.doesNotMatch(sklEv, /^0 detailed implementation/);
});

// ============================================================================
// 6. PARSE READINESS & JOB MATCH CALIBRATION (UNREADABLE OVERLAP, RESPONSIBILITIES & SUMMARY)
// ============================================================================
test("Phase 1.2.8C Calibration: Parse Readiness avoids duplicate corrupted deductions; Job Match supports auth/full-stack & requiredSkillsSummary", async () => {
  // Parse Readiness: corrupted non-password PDF marks metadata & page processing Unverified (not triple Failed)
  const corruptedExt = await extractPdfData(Buffer.from("corrupted-non-pdf"));
  const corruptedRep = evaluateATSCompatibility(corruptedExt);
  assert.equal(corruptedRep.score, null);
  assert.equal(corruptedRep.checks.find((c) => c.id === "ext_pdf_readable").status, "Failed");
  assert.equal(corruptedRep.checks.find((c) => c.id === "fs_metadata_permissions").status, "Unverified");
  assert.equal(corruptedRep.checks.find((c) => c.id === "fs_page_processing").status, "Unverified");

  // Clean synthetic binary PDF retains 100/100 & 100% coverage
  const cleanPdf = buildBinaryPdf([
    [
      "BT /F1 12 Tf 50 740 Td (Dev User | dev@example.com | +91 98765 11223) Tj ET",
      "BT /F1 12 Tf 50 710 Td (EDUCATION) Tj ET",
      "BT /F1 10 Tf 50 695 Td (B.Tech CS | Tech Univ | Expected May 2027) Tj ET",
      "BT /F1 12 Tf 50 665 Td (SKILLS) Tj ET",
      "BT /F1 10 Tf 50 650 Td (JavaScript, Node.js, PostgreSQL) Tj ET",
      "BT /F1 12 Tf 50 620 Td (PROJECTS) Tj ET",
      "BT /F1 10 Tf 50 605 Td (Auth Platform | Jan 2026 - Present) Tj ET",
      "BT /F1 10 Tf 50 590 Td (- Built REST APIs with JWT authentication in Node.js.) Tj ET",
    ].join("\n"),
  ]);
  const cleanRep = evaluateATSCompatibility(await extractPdfData(cleanPdf), { now: FIXED_NOW });
  assert.equal(cleanRep.score, 100);
  assert.equal(cleanRep.scoreRange.isExact, true);
  assert.equal(cleanRep.assessmentCoverage, 100);

  // Job Match calibration: conservative responsibility phrases + requiredSkillsSummary across ALL/ANY_OF/MIN_COUNT
  const jdCal = `
Required Skills:
- At least two of Python, Java, and Go
- Node.js or Express.js
- Docker
Responsibilities:
- Build full-stack web applications
- Implement user authentication and access control
- Perform database operations and schema normalization
- Write unit tests and fix regression bugs
`;
  const resumeCal = `
Samira Khan | samira@example.com
EDUCATION
B.Tech in Computer Science | City U | May 2024
PROJECTS
Cloud Portal | Jan 2025 - Present
- Built a full-stack web platform with Node.js APIs and implemented role-based access control authentication.
- Designed PostgreSQL database operations and normalized queries; debugged regression bugs in production endpoints.
- Tested the application and fixed bugs manually.
SKILLS
Python, Node.js
`;
  const jm = evaluateJobMatch(resumeCal, jdCal, { now: FIXED_NOW });
  assert.ok(jm.requiredSkillsSummary, "Expected additive requiredSkillsSummary");
  assert.equal(jm.requiredSkillsSummary.totalRequiredGroups, 3);
  // Group 1 (MIN_COUNT 2 of Python/Java/Go): only Python matched -> partiallySatisfied (NOT fullySatisfied!)
  // Group 2 (ANY_OF Node.js/Express.js): Node.js matched -> fullySatisfied
  // Group 3 (Docker): missing
  assert.equal(jm.requiredSkillsSummary.groupsWithDetectedEvidence, 2);
  assert.equal(jm.requiredSkillsSummary.fullySatisfiedGroups, 1);
  assert.equal(jm.requiredSkillsSummary.partiallySatisfiedGroups, 1);
  assert.equal(jm.requiredSkillsSummary.missingGroups, 1);

  const respCrit = jm.criteria.find((c) => c.id === "resp_activity_alignment");
  assert.ok(respCrit.matchedActivities.some((a) => /Full-stack/i.test(a)));
  assert.ok(respCrit.matchedActivities.some((a) => /Authentication/i.test(a)));
  assert.ok(respCrit.matchedActivities.some((a) => /Database/i.test(a)));
  assert.ok(respCrit.matchedActivities.some((a) => /Debugging/i.test(a)));
  assert.ok(respCrit.missingActivities.some((a) => /Automated testing/i.test(a)), "Generic manual testing must not satisfy automated unit test requirement");
});
