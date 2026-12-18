import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "os";
import path from "path";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { createEmptyResumeDraft } = await import(
  "../../client/src/lib/resumeTemplateSchema.js"
);
const { generateResumePdfBytes } = await import(
  "../../client/src/lib/resumePdfExport.js"
);
const {
  normalizeResumeAnalysisResponse,
  normalizeJobMatchResponse,
} = await import("../../client/src/lib/assessmentAdapters.js");

const { extractPdfData } = require("../../server/src/services/ats/pdfExtractionService.js");
const { evaluateATSCompatibility } = require("../../server/src/services/ats/atsCompatibilityEngine.js");
const { evaluateResumeQuality } = require("../../server/src/services/resumeQuality/resumeQualityEngine.js");
const { evaluateJobMatch } = require("../../server/src/services/jobMatch/jobMatchEngine.js");
const { analyzeResume } = require("../../server/src/controllers/resumeController.js");
const {
  computeDeterministicJobMatch,
  matchJobDescription,
} = require("../../server/src/controllers/jobMatchController.js");

function makeMockRes() {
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

function stripTimingAndTokens(value) {
  if (Array.isArray(value)) return value.map(stripTimingAndTokens);
  if (!value || typeof value !== "object") return value;
  const out = {};
  for (const key of Object.keys(value)) {
    if (
      key === "timings" ||
      key === "extractionMs" ||
      key === "structuredFactsToken" ||
      key === "resumeContext"
    ) {
      continue;
    }
    out[key] = stripTimingAndTokens(value[key]);
  }
  return out;
}

function buildFresherDraftWithHiddenSection() {
  const d = createEmptyResumeDraft();
  d.title = "Fresher Backend Engineer";
  d.personalInfo = {
    fullName: "Rohan Verma",
    email: "rohan.verma@example.com",
    phone: "+91-9000000021",
    location: "Bengaluru, India",
    linkedin: "https://linkedin.com/in/rohan-test",
    github: "https://github.com/rohan-test",
    portfolio: "",
    additionalLinks: [],
  };
  d.summary =
    "Computer Science student building backend web APIs using Node.js, MongoDB, and deterministic test suites.";
  d.education = [
    {
      id: "edu_1",
      institution: "National Institute of Engineering",
      degree: "B.Tech",
      fieldOfStudy: "Computer Science",
      startDate: "2023-08",
      endDate: "Expected May 2027",
      academicScore: "8.8 CGPA",
    },
  ];
  d.technicalSkills = [
    { id: "sk_1", category: "Languages & Backend", items: ["C++", "JavaScript", "Node.js", "MongoDB"] },
  ];
  d.projects = [
    {
      id: "prj_1",
      projectName: "QueryFlow Cache",
      technologies: ["C++", "Array<T>", "Node.js"],
      repositoryUrl: "https://github.com/rohan-test/queryflow",
      startDate: "2025-01",
      endDate: "2025-04",
      bullets: [
        "Engineered an Array<T> LRU cache in C++ and Node.js keeping lookup latency under 15ms.",
        "Added automated schema validation tests preventing invalid state transitions.",
      ],
    },
  ];
  d.achievements = [
    { id: "ach_1", text: "HIDDEN_SECRET_AWARD Kubernetes AWS TensorFlow PyTorch" },
  ];
  d.sectionMeta.hiddenSections = ["achievements"];
  return d;
}

function buildMultiPageExperiencedDraft() {
  const d = createEmptyResumeDraft();
  d.title = "Senior Platform Engineer — MultiPage";
  d.templateSettings.pageSize = "LETTER";
  d.personalInfo = {
    fullName: "Meera Krishnan",
    email: "meera.test@example.com",
    phone: "+1-555-010-9911",
    location: "Hyderabad, India",
    linkedin: "https://linkedin.com/in/meera-test",
    github: "https://github.com/meera-test",
    portfolio: "",
    additionalLinks: [],
  };
  d.summary =
    "Senior backend engineer with 5+ years delivering distributed Node.js, PostgreSQL, and Docker services.";
  d.education = [
    {
      id: "edu_1",
      institution: "State Engineering University",
      degree: "B.Tech",
      fieldOfStudy: "Computer Science",
      startDate: "2016-08",
      endDate: "2020-05",
    },
  ];
  d.technicalSkills = [
    { id: "sk_1", category: "Stack", items: ["Node.js", "TypeScript", "PostgreSQL", "Docker", "REST APIs"] },
  ];
  for (let i = 1; i <= 7; i += 1) {
    d.experience.push({
      id: `exp_${i}`,
      organization: `Systems Corp ${i}`,
      role: "Software Engineer",
      employmentType: "Full-time",
      startDate: `202${Math.min(5, Math.floor(i / 2))}-01`,
      endDate: `202${Math.min(5, Math.floor(i / 2) + 1)}-01`,
      bullets: [
        `Designed distributed microservice module #${i} in Node.js and TypeScript handling concurrent requests safely.`,
        `Implemented PostgreSQL indexing strategies and Docker deployment pipelines for service #${i}.`,
        `Reviewed pull requests and authored integration tests validating backward API compatibility.`,
      ],
    });
  }
  return d;
}

const TARGET_JD = `
Backend Developer (Entry Level)
Requirements:
- B.Tech in Computer Science or related field
- Strong experience building REST APIs with Node.js and MongoDB
- Proficiency in C++ or JavaScript
Preferred:
- Docker, TypeScript
Responsibilities:
- Design and test backend APIs
`;

test("Phase 2.7 scoring parity: identical generated PDF produces identical Parse Readiness, Resume Quality & Job Match across engines and controllers", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "careerai_p27_parity_"));

  try {
    const fresher = buildFresherDraftWithHiddenSection();
    const { bytes: fresherBytes } = await generateResumePdfBytes(fresher);
    const fresherBuf = Buffer.from(fresherBytes);
    const fresherExtraction = await extractPdfData(fresherBuf);

    // Hidden section MUST NOT exist in extracted PDF text
    assert.equal(fresherExtraction.text.includes("HIDDEN_SECRET_AWARD"), false);

    // 1. Direct deterministic scoring parity vs ResumeController (analyzeResume)
    const directAts = evaluateATSCompatibility(fresherExtraction);
    const directQuality = evaluateResumeQuality(fresherExtraction);

    const fresherPathA = path.join(tempDir, "fresher_a.pdf");
    fs.writeFileSync(fresherPathA, fresherBuf);
    const resCtrl = makeMockRes();
    await analyzeResume(
      {
        file: { path: fresherPathA },
        query: { mode: "deterministic" },
        body: {},
        user: { _id: "parity_user_1" },
      },
      resCtrl
    );

    assert.equal(resCtrl.statusCode, 200);
    assert.deepEqual(
      stripTimingAndTokens(resCtrl.body.analysis.atsCompatibility),
      stripTimingAndTokens(directAts)
    );
    assert.deepEqual(
      stripTimingAndTokens(resCtrl.body.analysis.resumeQuality),
      stripTimingAndTokens(directQuality)
    );

    // 2. Frontend normalization preserves identical scores, ranges & coverage
    const normResume = normalizeResumeAnalysisResponse(resCtrl.body.analysis);
    assert.equal(normResume.atsCompatibility.score, directAts.score);
    assert.equal(normResume.atsCompatibility.scoreRange.min, directAts.scoreRange.min);
    assert.equal(normResume.atsCompatibility.scoreRange.max, directAts.scoreRange.max);
    assert.equal(normResume.atsCompatibility.scoreRange.displayText, directAts.scoreRange.displayText);
    assert.equal(normResume.atsCompatibility.scoreRange.isExact, directAts.scoreRange.isExact);
    assert.equal(
      normResume.atsCompatibility.scoreRange.unverifiedWeight,
      directAts.scoreRange.unverifiedWeight
    );
    assert.equal(normResume.resumeQuality.score, directQuality.score);
    assert.equal(normResume.resumeQuality.scoreRange.min, directQuality.scoreRange.min);
    assert.equal(normResume.resumeQuality.scoreRange.max, directQuality.scoreRange.max);
    assert.equal(normResume.resumeQuality.scoreRange.displayText, directQuality.scoreRange.displayText);
    assert.equal(normResume.resumeQuality.scoreRange.isExact, directQuality.scoreRange.isExact);

    // 3. Job Match parity: direct evaluateJobMatch/computeDeterministicJobMatch vs JobMatchController
    const directJm = computeDeterministicJobMatch(fresherExtraction, TARGET_JD);
    const directAssess = evaluateJobMatch(fresherExtraction, TARGET_JD);
    assert.deepEqual(
      stripTimingAndTokens(directJm.jobMatchAssessment),
      stripTimingAndTokens(directAssess)
    );

    const fresherPathB = path.join(tempDir, "fresher_b.pdf");
    fs.writeFileSync(fresherPathB, fresherBuf);
    const jmCtrl = makeMockRes();
    await matchJobDescription(
      {
        file: { path: fresherPathB },
        query: { mode: "deterministic" },
        body: { jobDescription: TARGET_JD },
        user: { _id: "parity_user_1" },
      },
      jmCtrl
    );
    assert.equal(jmCtrl.statusCode, 200);
    assert.deepEqual(
      stripTimingAndTokens(jmCtrl.body.result.jobMatchAssessment),
      stripTimingAndTokens(directAssess)
    );
    const normJm = normalizeJobMatchResponse(jmCtrl.body.result);
    assert.equal(normJm.jobMatchAssessment.score, directAssess.score);
    assert.equal(
      normJm.jobMatchAssessment.eligibility.status,
      directAssess.eligibility.status
    );

    // 4. Multi-page experienced LETTER PDF parity check
    const multiDraft = buildMultiPageExperiencedDraft();
    const { bytes: multiBytes, pageCount: multiPages } = await generateResumePdfBytes(multiDraft);
    assert.ok(multiPages >= 2);
    const multiPath = path.join(tempDir, "multi.pdf");
    fs.writeFileSync(multiPath, Buffer.from(multiBytes));
    const multiCtrl = makeMockRes();
    await analyzeResume(
      {
        file: { path: multiPath },
        query: { mode: "deterministic" },
        body: {},
        user: { _id: "parity_user_1" },
      },
      multiCtrl
    );
    const multiExtract = await extractPdfData(Buffer.from(multiBytes));
    assert.deepEqual(
      stripTimingAndTokens(multiCtrl.body.analysis.atsCompatibility),
      stripTimingAndTokens(evaluateATSCompatibility(multiExtract))
    );
    assert.deepEqual(
      stripTimingAndTokens(multiCtrl.body.analysis.resumeQuality),
      stripTimingAndTokens(evaluateResumeQuality(multiExtract))
    );

    // 5. Minimal incomplete draft preserves unavailable/low-evidence parity without crashing
    const minimal = createEmptyResumeDraft();
    minimal.personalInfo.fullName = "Minimal Draft";
    const { bytes: minBytes } = await generateResumePdfBytes(minimal);
    const minExtract = await extractPdfData(Buffer.from(minBytes));
    const minPath = path.join(tempDir, "min.pdf");
    fs.writeFileSync(minPath, Buffer.from(minBytes));
    const minCtrl = makeMockRes();
    await analyzeResume(
      {
        file: { path: minPath },
        query: { mode: "deterministic" },
        body: {},
        user: { _id: "parity_user_1" },
      },
      minCtrl
    );
    assert.deepEqual(
      stripTimingAndTokens(minCtrl.body.analysis.resumeQuality),
      stripTimingAndTokens(evaluateResumeQuality(minExtract))
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
