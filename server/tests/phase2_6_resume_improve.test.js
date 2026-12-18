const test = require("node:test");
const assert = require("node:assert/strict");

const {
  improveResume,
  improveResumeContent,
  BUILDER_FIELD_LIMITS,
} = require("../src/controllers/resumeImproveController");
const {
  groundResumeImprovement,
  containsUnsafeMarkup,
} = require("../src/utils/aiGroundingUtils");

function createMockRes() {
  return {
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
}

test("HTTP 400 validation: rejects unsupported fieldType, invalid action, oversized text & unconsented context", async () => {
  for (const badBody of [
    {},
    { section: "   ", fieldType: "summary" },
    { section: "John Doe", fieldType: "fullName" },
    { section: "9.1 CGPA", fieldType: "academicScore" },
    { section: "Built APIs", fieldType: "project_bullet", action: "invent_metrics" },
    { section: "A".repeat(BUILDER_FIELD_LIMITS.achievement + 1), fieldType: "achievement", maxLength: 9999 },
    {
      section: "Built REST APIs",
      fieldType: "project_bullet",
      includeContext: false,
      contextSnippet: { projectName: "Secret" },
    },
    {
      section: "Built REST APIs",
      fieldType: "project_bullet",
      includeFullContext: true,
      resumeText: "Full resume dump",
    },
  ]) {
    const res = createMockRes();
    await improveResume({ body: badBody }, res);
    assert.equal(res.statusCode, 400, `Expected 400 for body ${JSON.stringify(badBody)}`);
    assert.equal(res.body.success, false);
  }
});

test("Grounding catches unit mismatches (15ms -> 15%), unresolved placeholders, fabricated claims & unsafe markup", () => {
  // 1. Same number with wrong unit ("15ms" -> "15%") must be flagged & blocked from safe auto-apply
  const unitMismatch = groundResumeImprovement(
    {
      original: "Optimized endpoint latency to 15ms using caching.",
      improved: "Improved endpoint performance by 15% using caching.",
      changes: ["Strengthened verb."],
    },
    {
      section: "Optimized endpoint latency to 15ms using caching.",
      restrictSkillsToSelectedOnly: true,
      checkUnitMismatches: true,
      checkFabricatedClaims: true,
    }
  );
  assert.ok(unitMismatch.improved.includes("[verified percentage]%"));
  assert.equal(unitMismatch.hasUnresolvedPlaceholders, true);

  // 2. Non-numeric fabricated claim (leadership/enterprise inflation)
  const claimOut = groundResumeImprovement(
    {
      original: "Built REST API endpoints in Node.js.",
      improved: "Led a team of engineers to build enterprise-wide REST API endpoints in Node.js.",
      changes: ["Enhanced impact."],
    },
    {
      section: "Built REST API endpoints in Node.js.",
      restrictSkillsToSelectedOnly: true,
      checkUnitMismatches: true,
      checkFabricatedClaims: true,
    }
  );
  assert.ok(claimOut.fabricatedClaimsDetected.length >= 1);

  // 3. Opt-in context technology MUST NOT allow inventing unmentioned tech in selected bullet
  assert.throws(
    () =>
      groundResumeImprovement(
        {
          original: "Implemented backend request validation handlers.",
          improved: "Implemented backend request validation handlers deployed via Docker.",
          changes: ["Added tech detail."],
        },
        {
          section: "Implemented backend request validation handlers.",
          resumeContext: "Related Stack: Docker, AWS",
          restrictSkillsToSelectedOnly: true,
          checkUnitMismatches: true,
          checkFabricatedClaims: true,
        }
      ),
    /unsupported technologies: Docker/i
  );

  // 4. Legitimate programming generics/comparisons pass markup check; real XSS/HTML blocked
  assert.equal(containsUnsafeMarkup("Built Array<T> ring buffers with p99 <= 15ms & C++/C# bindings."), false);
  assert.equal(containsUnsafeMarkup("Built engine <script>alert(1)</script>"), true);
});

test("Builder actions preserve syntax, enforce server field maxLength without truncation & return 503 on failure", async () => {
  // Valid rewrite preserving Array<T>, C++, C#, Node.js & matching metrics
  let capturedPrompt = "";
  const ok = await improveResumeContent({
    section: "Built C++ Array<T> cache reducing latency to 15ms.",
    action: "make_concise",
    fieldType: "experience_bullet",
    maxLength: 99999, // ignored cleanly in favor of server 500 ceiling
    includeContext: true,
    optionalContextText: "Role: Systems Intern",
    providers: {
      groq: async (prompt) => {
        capturedPrompt = prompt;
        return JSON.stringify({
          original: "Built C++ Array<T> cache reducing latency to 15ms.",
          improved: "Built a C++ Array<T> cache keeping latency at 15ms.",
          changes: ["Condensed phrasing cleanly."],
          followUpQuestions: ["What workload or request rate was benchmarked?"],
        });
      },
    },
  });

  assert.ok(capturedPrompt.includes("Make the text tighter and more concise"));
  assert.ok(capturedPrompt.includes("strictly <= 500 characters"));
  assert.equal(ok.result.improved, "Built a C++ Array<T> cache keeping latency at 15ms.");
  assert.equal(ok.result.canApplySafely, true);
  assert.equal(ok.result.maxLength, 500);
  assert.equal(ok.result.followUpQuestions.length, 1);

  // Oversized AI response sets exceedsMaxLength & canApplySafely: false WITHOUT truncating improved
  const longText = `Built ${"clean ".repeat(95)}module.`;
  const tooLong = await improveResumeContent({
    section: "Built clean module.",
    action: "improve_wording",
    fieldType: "achievement", // limit = 400
    providers: {
      groq: async () =>
        JSON.stringify({
          original: "Built clean module.",
          improved: longText,
          changes: ["Expanded details."],
        }),
    },
  });
  assert.equal(tooLong.result.exceedsMaxLength, true);
  assert.equal(tooLong.result.canApplySafely, false);
  assert.equal(tooLong.result.improved, longText.trim(), "Must not silently truncate AI output");

  // Legacy ResumeAnalyzer.jsx call preserves backward contract
  const legacy = await improveResumeContent({
    section: "Developed backend APIs",
    resumeText: "Skills: Node.js",
    includeFullContext: true,
    providers: {
      groq: async () =>
        JSON.stringify({
          original: "Developed backend APIs",
          improved: "Engineered Node.js backend APIs.",
          changes: ["Added specific stack wording from authorized context."],
        }),
    },
  });
  assert.equal(legacy.result.improved, "Engineered Node.js backend APIs.");

  // All cloud providers fail -> controller returns 503 cleanly (never fabricates fallback rewrite)
  await assert.rejects(
    () =>
      improveResumeContent({
        section: "Developed backend APIs",
        action: "improve_wording",
        fieldType: "summary",
        providers: {
          groq: async () => {
            throw Object.assign(new Error("Groq down"), { status: 503 });
          },
          gemini: async () => {
            throw Object.assign(new Error("Gemini down"), { status: 503 });
          },
        },
      }),
    (err) => err.statusCode === 503
  );
});
