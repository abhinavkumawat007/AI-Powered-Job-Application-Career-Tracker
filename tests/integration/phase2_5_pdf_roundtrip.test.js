const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const { extractPdfData } = require("../../server/src/services/ats/pdfExtractionService");
const { evaluateATSCompatibility } = require("../../server/src/services/ats/atsCompatibilityEngine");

async function loadClientPdfExporter() {
  const modUrl = pathToFileURL(
    path.resolve(__dirname, "../../client/src/lib/resumePdfExport.js")
  ).href;
  return import(modUrl);
}

function buildRoundTripFixtures() {
  const fresher = {
    title: "Fresher Software Developer",
    templateSettings: {
      pageSize: "A4",
      fontFamily: "helvetica",
      fontSize: 9.5,
      lineSpacing: 1.1,
      sectionSpacing: 6,
      marginPreset: "compact",
      accentColor: "#000000",
    },
    personalInfo: {
      fullName: "Aarav Sharma",
      professionalTitle: "Computer Science Undergraduate",
      email: "aarav.sharma@example.com",
      phone: "+91-9000000001",
      location: "Pune, India",
      linkedin: "https://linkedin.com/in/aarav-demo",
      github: "https://github.com/aarav-demo",
      portfolio: "https://aarav-demo.example.com",
      additionalLinks: [
        { id: "l1", label: "CodeChef", url: "https://www.codechef.com/users/aarav_demo" },
      ],
    },
    summary:
      "Computer Science undergraduate building full-stack MERN and C++ Array<T> applications with deterministic test verification.",
    education: [
      {
        id: "edu1",
        institution: "National Institute of Technology",
        degree: "B.Tech",
        fieldOfStudy: "Computer Science",
        location: "Pune",
        startDate: "2023-08",
        endDate: "Expected May 2027",
        academicScore: "8.9 CGPA",
      },
    ],
    technicalSkills: [
      {
        id: "sk1",
        category: "Languages",
        items: ["C++", "C#", "JavaScript", "TypeScript", "Python"],
      },
      {
        id: "sk2",
        category: "Backend & Data",
        items: ["Node.js", "Express.js", "MongoDB", "PostgreSQL"],
      },
    ],
    projects: [
      {
        id: "prj1",
        projectName: "Streamline API Gateway",
        technologies: ["Node.js", "Express.js", "MongoDB"],
        repositoryUrl: "https://github.com/aarav-demo/gateway",
        liveUrl: "https://gateway.example.com",
        startDate: "2025-01",
        endDate: "2025-04",
        bullets: [
          "Implemented JWT verification middleware ensuring latency <= 15ms across protected API routes.",
          "Created deterministic validation helpers blocking duplicate subdocument identifiers.",
        ],
      },
    ],
    certifications: [
      {
        id: "crt1",
        certificationName: "MongoDB Node.js Developer",
        issuer: "MongoDB University",
        credentialId: "MDB-10293",
        issueDate: "2025-02",
        credentialUrl: "https://university.mongodb.com/verify/MDB-10293",
      },
    ],
    achievements: [{ id: "ach1", text: "Finalist in National Coding Olympiad 2025" }],
    languages: [{ id: "lng1", name: "English", proficiency: "Fluent" }],
    customSections: [],
    sectionMeta: {
      order: [
        "summary",
        "education",
        "technicalSkills",
        "experience",
        "projects",
        "certifications",
        "achievements",
        "languages",
      ],
      hiddenSections: ["achievements"],
      customTitles: {},
    },
  };

  const experienced = {
    ...fresher,
    title: "Senior Platform Engineer",
    templateSettings: {
      pageSize: "LETTER",
      fontFamily: "helvetica",
      fontSize: 10.5,
      lineSpacing: 1.25,
      sectionSpacing: 12,
      marginPreset: "normal",
      accentColor: "#000000",
    },
    personalInfo: {
      ...fresher.personalInfo,
      fullName: "José García-Łukasz",
      professionalTitle: "Senior Backend & Distributed Systems Engineer",
    },
    summary:
      "Distributed systems engineer shipping C++, C#, Node.js, and Array<T> engines where p99 <= 12ms and reliability >= 99.95%.\nFocused on fault-tolerant API pipelines and strict deterministic schemas.",
    experience: Array.from({ length: 5 }, (_, idx) => ({
      id: `exp_${idx + 1}`,
      organization: `Nimbus Cloud Corp Role ${idx + 1}`,
      role: idx === 0 ? "Staff Backend Engineer" : `Software Engineer ${idx + 1}`,
      employmentType: "Full-time",
      location: "Bengaluru, India",
      startDate: `${2019 + idx}-01`,
      endDate: idx === 4 ? "" : `${2020 + idx}-12`,
      currentlyWorking: idx === 4,
      bullets: [
        `Designed service pipeline ${idx + 1} handling Array<T> events with p95 ≤ 18ms and zero schema corruption.`,
        `Coordinated zero-downtime PostgreSQL & MongoDB migrations across 8 backend services.`,
        `Reduced cold-start allocation overhead via C++ ring-buffer batching by modularizing RPC codecs.`,
      ],
    })),
    sectionMeta: {
      order: [
        "summary",
        "experience",
        "projects",
        "technicalSkills",
        "education",
        "certifications",
        "languages",
      ],
      hiddenSections: [],
      customTitles: {
        technicalSkills: "Core Engineering Stack",
      },
    },
  };

  return { fresher, experienced };
}

test("Phase 2.5 round-trip: exported A4 & LETTER PDFs pass pdf-parse extraction, /Annots links & Parse Readiness geometry", async () => {
  const { generateResumePdfBytes } = await loadClientPdfExporter();
  const { fresher, experienced } = buildRoundTripFixtures();

  // 1. A4 Fresher PDF with hidden section omitted
  const fresherPdf = await generateResumePdfBytes(fresher);
  assert.equal(fresherPdf.pageCount, 1);

  const extractedFresher = await extractPdfData(Buffer.from(fresherPdf.bytes));
  assert.equal(extractedFresher.status, "ok");
  assert.equal(extractedFresher.readable, true);
  assert.equal(extractedFresher.hasMeaningfulText, true);
  assert.equal(extractedFresher.totalPages, 1);
  assert.ok(Math.abs(extractedFresher.pageTypes[0].width - 595.28) < 1.5);
  assert.ok(Math.abs(extractedFresher.pageTypes[0].height - 841.89) < 1.5);

  const txtF = extractedFresher.text;
  assert.ok(txtF.includes("Aarav Sharma"));
  assert.ok(txtF.includes("C++"));
  assert.ok(txtF.includes("C#"));
  assert.ok(txtF.includes("Node.js"));
  assert.ok(txtF.includes("Array<T>"));
  assert.ok(txtF.includes("<= 15ms"));
  assert.ok(!txtF.includes("National Coding Olympiad"), "Hidden section must not appear in PDF");

  const linkUrlsF = new Set(extractedFresher.links.map((l) => l.url.replace(/\/$/, "")));
  assert.ok(linkUrlsF.has("https://linkedin.com/in/aarav-demo"));
  assert.ok(linkUrlsF.has("https://github.com/aarav-demo"));
  assert.ok(linkUrlsF.has("https://aarav-demo.example.com"));
  assert.ok(linkUrlsF.has("https://www.codechef.com/users/aarav_demo"));
  assert.ok(linkUrlsF.has("https://github.com/aarav-demo/gateway"));
  assert.ok(linkUrlsF.has("https://gateway.example.com"));
  assert.ok(linkUrlsF.has("https://university.mongodb.com/verify/MDB-10293"));

  const diagF = evaluateATSCompatibility(extractedFresher);
  assert.equal(diagF.assessmentStatus, "completed");
  assert.equal(diagF.assessmentCoverage, 100);
  assert.ok(diagF.score >= 95, `Expected high Parse Readiness score, got ${diagF.score}`);
  for (const chk of diagF.checks.filter((c) => !c.id.startsWith("sec_"))) {
    assert.equal(
      chk.earnedPoints,
      chk.maxWeight,
      `Expected full credit on check ${chk.id}: ${chk.explanation || chk.reason || ""}`
    );
  }

  // 2. LETTER Experienced multi-page PDF with Unicode & custom heading
  const expPdf = await generateResumePdfBytes(experienced);
  assert.ok(expPdf.pageCount >= 2, `Expected >=2 pages for experienced resume, got ${expPdf.pageCount}`);

  const extractedExp = await extractPdfData(Buffer.from(expPdf.bytes));
  assert.equal(extractedExp.status, "ok");
  assert.equal(extractedExp.totalPages, expPdf.pageCount);
  assert.ok(Math.abs(extractedExp.pageTypes[0].width - 612) < 1.5);
  assert.ok(Math.abs(extractedExp.pageTypes[0].height - 792) < 1.5);

  const txtE = extractedExp.text;
  assert.ok(txtE.includes("José García-Łukasz"));
  assert.ok(txtE.includes("CORE ENGINEERING STACK"));
  assert.ok(txtE.includes("≤ 18ms"));
  assert.ok(txtE.includes("p99 <= 12ms"));
  assert.ok(txtE.includes("Staff Backend Engineer — Nimbus Cloud Corp Role 1"));

  const diagE = evaluateATSCompatibility(extractedExp);
  assert.equal(diagE.assessmentStatus, "completed");
  assert.equal(diagE.assessmentCoverage, 100);
  assert.ok(diagE.score >= 92, `Expected high Parse Readiness score on LETTER multi-page, got ${diagE.score}`);
  for (const chk of diagE.checks.filter((c) => !c.id.startsWith("sec_"))) {
    assert.equal(
      chk.earnedPoints,
      chk.maxWeight,
      `Expected full credit on check ${chk.id}: ${chk.explanation || chk.reason || ""}`
    );
  }
});
