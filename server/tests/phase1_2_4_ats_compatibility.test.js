const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const {
  ENGINE_VERSION,
  MIN_ASSESSMENT_COVERAGE,
  STATUS,
  CATEGORY_META,
} = require("../src/services/ats/atsCompatibilityConfig");
const { extractPdfData } = require("../src/services/ats/pdfExtractionService");
const {
  evaluateATSCompatibility,
  aggregateCompatibilityChecks,
} = require("../src/services/ats/atsCompatibilityEngine");
const { analyzeResume } = require("../src/controllers/resumeController");

/**
 * Minimal multi-page text PDF generator for realistic parser tests.
 */
function buildSyntheticPdfBuffer(pageLinesList) {
  const pageCount = pageLinesList.length;
  const objects = [];
  // 1: Catalog, 2: Pages, 3: Font
  objects.push("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj");

  const pageObjNums = [];
  const baseObjNum = 4;
  for (let i = 0; i < pageCount; i++) {
    pageObjNums.push(baseObjNum + i * 2);
  }
  objects.push(
    `2 0 obj << /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageCount} >> endobj`
  );
  objects.push(
    "3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj"
  );

  for (let i = 0; i < pageCount; i++) {
    const pageObjNum = baseObjNum + i * 2;
    const contentObjNum = pageObjNum + 1;
    const lines = pageLinesList[i];

    const streamOps = ["BT", "/F1 11 Tf", "50 750 Td"];
    lines.forEach((line, idx) => {
      const escaped = line
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
      if (idx === 0) {
        streamOps.push(`(${escaped}) Tj`);
      } else {
        streamOps.push(`0 -16 Td (${escaped}) Tj`);
      }
    });
    streamOps.push("ET");
    const streamBody = streamOps.join("\n");

    objects.push(
      `${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${contentObjNum} 0 R /Resources << /Font << /F1 3 0 R >> >> >> endobj`
    );
    objects.push(
      `${contentObjNum} 0 obj << /Length ${Buffer.byteLength(streamBody, "utf8")} >> stream\n${streamBody}\nendstream endobj`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj + "\n";
  }

  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return Buffer.from(pdf, "utf8");
}

function makeTextExtraction(text, overrides = {}) {
  return {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    text,
    pages: [text],
    totalPages: 1,
    info: { PDFFormatVersion: "1.4", IsAcroFormPresent: false, IsXFAPresent: false },
    pageInfos: [{ pageNumber: 1, width: 612, height: 792, links: [] }],
    links: [],
    tablesDetectedCount: 0,
    tableCheckRan: true,
    ...overrides,
  };
}

// ======================================================
// 1. REAL SYNTHETIC PDF FIXTURES (SINGLE-COLUMN, 4-PAGE, IMAGE-ONLY, EMPTY, CORRUPTED)
// ======================================================

test("ATS Compatibility: parses well-structured single-column synthetic PDF with exact arithmetic & no PII leak", async () => {
  const pdfBuf = buildSyntheticPdfBuffer([
    [
      "Aarav Sharma",
      "aarav.sharma@example.com | 9876543210 | https://linkedin.com/in/aarav | https://github.com/aarav",
      "Professional Summary",
      "Early-career software engineer focused on full-stack web systems.",
      "Education",
      "B.Tech in Computer Science, Expected May 2027, CGPA 8.7",
      "Technical Skills",
      "JavaScript, TypeScript, React.js, Node.js, MongoDB, Git",
      "Projects",
      "Career Tracker Platform (Jan 2026 - Present)",
      "Built REST APIs with Node.js and MongoDB serving 200+ users.",
    ],
  ]);

  const extraction = await extractPdfData(pdfBuf);
  assert.equal(extraction.status, "ok");
  assert.equal(extraction.readable, true);
  assert.equal(extraction.hasMeaningfulText, true);

  const report = evaluateATSCompatibility(extraction, {
    now: new Date("2026-12-16T10:00:00Z"),
  });

  assert.equal(report.version, ENGINE_VERSION);
  assert.equal(report.minCoverageThreshold, 75);
  assert.equal(report.assessmentStatus, "completed");
  assert.ok(report.rawCoverage >= 75);
  assert.ok(report.score >= 90 && report.score <= 100);

  // Real PDF coordinate geometry assesses overlap and positioning cleanly (0 unverified),
  // whereas text-only fallback keeps the 2 geometry criteria Unverified.
  const unverified = report.checks.filter((c) => c.status === STATUS.UNVERIFIED);
  assert.equal(unverified.length, 0);

  const textOnlyRep = evaluateATSCompatibility(makeTextExtraction(extraction.text), {
    now: new Date("2026-12-16T10:00:00Z"),
  });
  const textUnverified = textOnlyRep.checks.filter((c) => c.status === STATUS.UNVERIFIED);
  assert.equal(textUnverified.length, 2);
  for (const c of textUnverified) {
    assert.equal(c.earnedPoints, 0);
  }

  // Verify arithmetic reconciliation across categories
  const cats = Object.values(report.breakdown);
  assert.equal(
    cats.reduce((s, c) => s + c.maxWeight, 0),
    100
  );
  assert.equal(
    cats.reduce((s, c) => s + c.applicableWeight, 0),
    report.totals.totalApplicableWeight
  );
  assert.equal(
    cats.reduce((s, c) => s + c.assessableWeight, 0),
    report.totals.assessableApplicableWeight
  );
  assert.equal(
    Math.round(cats.reduce((s, c) => s + c.earnedPoints, 0) * 100) / 100,
    report.totals.rawEarnedPoints
  );

  // Privacy check: raw PII and full resume text must not leak into report
  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes("aarav.sharma@example.com"), false);
  assert.equal(serialized.includes("9876543210"), false);

  // Determinism check: identical input -> identical output
  const report2 = evaluateATSCompatibility(extraction, {
    now: new Date("2026-12-16T10:00:00Z"),
  });
  assert.deepEqual(report, report2);
});

test("ATS Compatibility: readable 4-page synthetic PDF receives zero page-count deduction", async () => {
  const pages = [
    [
      "Priya Nair",
      "priya@example.com | +91 98765 43210",
      "Professional Experience",
      "Senior Engineer, Acme Corp (Jan 2021 - Present)",
      "Led backend platform architecture and API performance tuning.",
    ],
    [
      "Projects",
      "Distributed Job Queue (Mar 2023 - Aug 2023)",
      "Implemented scalable worker pipelines using Node.js and Redis.",
    ],
    [
      "Academic Background",
      "M.Tech in Computer Science (2018 - 2020)",
    ],
    [
      "Technical Proficiencies",
      "Node.js, TypeScript, PostgreSQL, Docker, Kubernetes",
    ],
  ];

  const pdfBuf = buildSyntheticPdfBuffer(pages);
  const extraction = await extractPdfData(pdfBuf);
  assert.equal(extraction.totalPages, 4);

  const report = evaluateATSCompatibility(extraction);
  assert.equal(report.assessmentStatus, "completed");
  const pageCheck = report.checks.find((c) => c.id === "fs_page_processing");
  assert.equal(pageCheck.status, STATUS.PASSED);
  assert.equal(pageCheck.earnedPoints, pageCheck.maxWeight);
  assert.ok(
    report.informationalWarnings.some((w) => w.includes("4 pages"))
  );
});

test("ATS Compatibility: empty, corrupted, and image-only PDFs fail safely with score: null", async () => {
  // 1. Empty buffer
  const emptyExt = await extractPdfData(Buffer.alloc(0));
  const emptyRep = evaluateATSCompatibility(emptyExt);
  assert.equal(emptyRep.score, null);
  assert.equal(emptyRep.assessmentStatus, "unreadable");
  assert.equal(emptyRep.criticalExtractionPassed, false);

  // 2. Corrupted PDF
  const badExt = await extractPdfData(Buffer.from("not-a-pdf-file"));
  const badRep = evaluateATSCompatibility(badExt);
  assert.equal(badRep.score, null);
  assert.equal(badRep.assessmentStatus, "unreadable");

  // 3. Blank PDF (0 extractable text and 0 image XObjects) -> status "empty", score null
  const blankPdf = buildSyntheticPdfBuffer([[]]);
  const blankExt = await extractPdfData(blankPdf);
  assert.equal(blankExt.status, "empty");
  assert.equal(blankExt.totalPages, 1);
  assert.equal(blankExt.hasMeaningfulText, false);
  const blankRep = evaluateATSCompatibility(blankExt);
  assert.equal(blankRep.score, null);
  assert.equal(blankRep.assessmentStatus, "unreadable");

  // 4. Image-only scanned PDF with real XObject Image -> status "image_only", score null
  const imageStream = "q 100 0 0 100 50 650 cm /Im0 Do Q";
  const imageOnlyPdf = Buffer.from(
    `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /XObject << /Im0 5 0 R >> >> >> endobj
4 0 obj << /Length ${imageStream.length} >> stream
${imageStream}
endstream endobj
5 0 obj << /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 1 >> stream
\x00
endstream endobj
trailer << /Root 1 0 R >>
%%EOF`,
    "latin1"
  );
  const imgExt = await extractPdfData(imageOnlyPdf);
  assert.equal(imgExt.status, "image_only");
  assert.equal(imgExt.totalPages, 1);
  assert.equal(imgExt.hasMeaningfulText, false);
  const imgRep = evaluateATSCompatibility(imgExt);
  assert.equal(imgRep.score, null);
  assert.equal(imgRep.assessmentStatus, "unreadable");
  // File processing succeeded separately from lack of selectable text
  assert.equal(imgRep.checks.find((c) => c.id === "fs_page_processing").status, STATUS.PASSED);

  // Controller returns 400 with additive atsCompatibility on image-only PDF
  const tmpPath = path.join(os.tmpdir(), `img-only-${Date.now()}.pdf`);
  fs.writeFileSync(tmpPath, imageOnlyPdf);
  const mockRes = {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(p) {
      this.body = p;
      return this;
    },
  };
  await analyzeResume({ file: { path: tmpPath }, query: {}, body: {} }, mockRes);
  assert.equal(mockRes.statusCode, 400);
  assert.equal(mockRes.body.atsCompatibility.score, null);
});

// ======================================================
// 2. PHONE NUMBER EXTRACTION & REGISTRATION ID REJECTION
// ======================================================

test("ATS Compatibility: valid plain 10-digit Indian phone in header vs identical numeric Registration ID", () => {
  const validPhoneResume = `
Rohan Verma
rohan@example.com | 9876543210

Education
B.Tech CS (2022 - 2026)

Technical Skills
JavaScript, React, Node.js
`;
  const regIdResume = `
Rohan Verma
rohan@example.com
Reg No: 9876543210
Certification ID: 8765432109

Education
B.Tech CS (2022 - 2026)

Technical Skills
JavaScript, React, Node.js
`;

  const withPhone = evaluateATSCompatibility(makeTextExtraction(validPhoneResume));
  const withRegIdOnly = evaluateATSCompatibility(makeTextExtraction(regIdResume));

  const phoneCheckValid = withPhone.checks.find((c) => c.id === "cnt_phone");
  const phoneCheckRegId = withRegIdOnly.checks.find((c) => c.id === "cnt_phone");

  assert.equal(phoneCheckValid.status, STATUS.PASSED);
  assert.equal(phoneCheckValid.earnedPoints, 6);
  assert.equal(phoneCheckRegId.status, STATUS.FAILED);
  assert.equal(phoneCheckRegId.earnedPoints, 0);

  // Removing contact info cannot improve contact assessment
  assert.ok(
    withPhone.breakdown.contact_extraction.earnedPoints >
      withRegIdOnly.breakdown.contact_extraction.earnedPoints
  );

  // International phone formats
  const intlResume = `
Alice Smith
alice@example.com | +44 7911 123456 | +1 (555) 234-5678
Education
B.S. CS (2020 - 2024)
Skills
Python, SQL
`;
  const intlRep = evaluateATSCompatibility(makeTextExtraction(intlResume));
  assert.equal(
    intlRep.checks.find((c) => c.id === "cnt_phone").status,
    STATUS.PASSED
  );
});

// ======================================================
// 3. ALTERNATIVE HEADINGS, NONSTANDARD HEADINGS & OPTIONAL SECTIONS
// ======================================================

test("ATS Compatibility: supports alternative section headings, fresher optional sections, and penalizes unrecognized headings", () => {
  const altHeadingsFresher = `
Neha Kulkarni
neha@example.com | +91 98123 45678

Academic Background
B.E. Computer Engineering (Expected May 2027)

Technical Proficiencies
Python, FastAPI, PostgreSQL

Personal Projects
Study Planner (Jan 2026 - Present)
Built REST APIs with FastAPI.
`;

  const altRep = evaluateATSCompatibility(
    makeTextExtraction(altHeadingsFresher),
    { now: new Date("2026-12-16T10:00:00Z") }
  );
  assert.equal(
    altRep.checks.find((c) => c.id === "sec_core_headings").status,
    STATUS.PASSED
  );
  // Optional profile links excluded cleanly
  assert.equal(
    altRep.checks.find((c) => c.id === "cnt_profile_links").status,
    STATUS.NOT_APPLICABLE
  );

  const nonstandardHeadings = `
Neha Kulkarni
neha@example.com | 9812345678

WHAT I DO BEST
JavaScript, React

MY COOL JOURNEY
Built web apps (2024 - 2025)
`;
  const nonStdRep = evaluateATSCompatibility(
    makeTextExtraction(nonstandardHeadings)
  );
  assert.equal(
    nonStdRep.checks.find((c) => c.id === "sec_core_headings").status,
    STATUS.FAILED
  );
  // No duplicate deduction on sec_heading_isolation when 0 headings recognized
  assert.equal(
    nonStdRep.checks.find((c) => c.id === "sec_heading_isolation").status,
    STATUS.NOT_APPLICABLE
  );
});

// ======================================================
// 4. READABLE TABLE/MULTI-COLUMN VS DISRUPTED INTERLEAVING
// ======================================================

test("ATS Compatibility: readable table/right-aligned layout receives full credit; disrupted multi-column loses points", () => {
  const readableTableResume = `
Dev Candidate
dev@example.com | +91 99887 76655
Education
B.Tech Computer Science\t2022 - 2026
Professional Experience
Backend Intern, FinTech Co\tMay 2025 - Jul 2025
Developed REST APIs with Node.js.
Technical Skills
Node.js\tPostgreSQL\tDocker
`;
  const readableExt = makeTextExtraction(readableTableResume, {
    tablesDetectedCount: 1,
  });
  const readableRep = evaluateATSCompatibility(readableExt);
  const layColOk = readableRep.checks.find(
    (c) => c.id === "lay_column_interleaving"
  );
  assert.equal(layColOk.status, STATUS.PASSED);
  assert.equal(layColOk.earnedPoints, layColOk.maxWeight);

  const disruptedMultiCol = `
Dev Candidate
dev@example.com | +91 99887 76655
Technical Skills\tProfessional Experience
Built distributed payment gateway handling high concurrency\tImplemented React dashboard with Redux state management
Maintained PostgreSQL schemas and automated migrations\tCollaborated with cross-functional design and QA engineers
Education
B.Tech CS (2021 - 2025)
`;
  const disruptedRep = evaluateATSCompatibility(
    makeTextExtraction(disruptedMultiCol, { tablesDetectedCount: 2 })
  );
  const layColBad = disruptedRep.checks.find(
    (c) => c.id === "lay_column_interleaving"
  );
  assert.notEqual(layColBad.status, STATUS.PASSED);
  assert.ok(layColBad.earnedPoints < layColBad.maxWeight);
});

// ======================================================
// 5. DATES, ENCODING, FRAGMENTATION & ALTERNATIVE LAYOUT ORDER
// ======================================================

test("ATS Compatibility: handles reversed parseable dates, malformed dates, broken encoding, and bottom contact order", () => {
  // Bottom contact layout + parseable reversed range
  const bottomContactReversed = `
Professional Summary
Backend engineer specializing in APIs.

Experience
Software Engineer (Aug 2024 - Jan 2023)
Built microservices.

Education
B.Tech CS (Expected May 2027)

Contact
sam@example.com | Phone: 9876543210
`;
  const rep = evaluateATSCompatibility(
    makeTextExtraction(bottomContactReversed),
    { now: new Date("2026-12-16T10:00:00Z") }
  );
  // Contact at bottom does NOT penalize reading sequence
  assert.equal(
    rep.checks.find((c) => c.id === "lay_extraction_sequence").status,
    STATUS.PASSED
  );
  // Reversed range is still parseable, while logging a chronological consistency warning
  assert.equal(
    rep.checks.find((c) => c.id === "dt_valid_formats").status,
    STATUS.PASSED
  );
  assert.ok(
    rep.informationalWarnings.some((w) => w.toLowerCase().includes("reversed"))
  );

  // Broken encoding & fragmented words
  const brokenResume = `
S o f t w a r e   E n g i n e e r
E d u c a t i o n
\ufffd\ufffd\ufffd\ufffd B.Tech 13/2024 - ???
test@example.com | 9876543210
`;
  const brokenRep = evaluateATSCompatibility(makeTextExtraction(brokenResume));
  assert.ok(brokenRep.score < rep.score);
  assert.notEqual(
    brokenRep.checks.find((c) => c.id === "ext_encoding_integrity").status,
    STATUS.PASSED
  );
  assert.notEqual(
    brokenRep.checks.find((c) => c.id === "ext_word_continuity").status,
    STATUS.PASSED
  );
  assert.notEqual(
    brokenRep.checks.find((c) => c.id === "dt_valid_formats").status,
    STATUS.PASSED
  );
});

// ======================================================
// 6. COVERAGE THRESHOLD BOUNDARIES (74.9% vs 75.0%), ZERO WEIGHT & CRITICAL FAILURE GATE
// ======================================================

test("ATS Compatibility: enforces unrounded 75% threshold, zero assessable weight, and critical extraction failure gate", () => {
  // 1. 74.9% unrounded coverage -> rounds to 75 for display, MUST still return insufficient_evidence!
  const checks749 = [
    {
      id: "c1",
      category: CATEGORY_META.TEXT_EXTRACTION.id,
      maxWeight: 749,
      earnedPoints: 749,
      status: STATUS.PASSED,
      evidence: "ok",
      explanation: "ok",
    },
    {
      id: "c2",
      category: CATEGORY_META.READING_ORDER_LAYOUT.id,
      maxWeight: 251,
      earnedPoints: 0,
      status: STATUS.UNVERIFIED,
      evidence: "unverified",
      explanation: "unverified",
    },
  ];
  const res749 = aggregateCompatibilityChecks({
    checks: checks749,
    criticalExtractionPassed: true,
    minCoverageThreshold: MIN_ASSESSMENT_COVERAGE,
  });
  assert.equal(res749.rawCoverage, 74.9);
  assert.equal(res749.assessmentCoverage, 75);
  assert.equal(res749.score, null);
  assert.equal(res749.assessmentStatus, "insufficient_evidence");

  // 2. Exact 75.0% coverage -> completed
  const checks750 = [
    {
      id: "c1",
      category: CATEGORY_META.TEXT_EXTRACTION.id,
      maxWeight: 75,
      earnedPoints: 60,
      status: STATUS.PARTIALLY_PASSED,
      evidence: "ok",
      explanation: "ok",
    },
    {
      id: "c2",
      category: CATEGORY_META.READING_ORDER_LAYOUT.id,
      maxWeight: 25,
      earnedPoints: 0,
      status: STATUS.UNVERIFIED,
      evidence: "unverified",
      explanation: "unverified",
    },
  ];
  const res750 = aggregateCompatibilityChecks({
    checks: checks750,
    criticalExtractionPassed: true,
    minCoverageThreshold: MIN_ASSESSMENT_COVERAGE,
  });
  assert.equal(res750.rawCoverage, 75);
  assert.equal(res750.assessmentStatus, "completed");
  assert.equal(res750.score, 80); // 60 / 75 * 100

  // 3. Critical extraction failure despite >= 75% coverage -> score must remain null!
  const resCriticalFail = aggregateCompatibilityChecks({
    checks: checks750,
    criticalExtractionPassed: false,
    extraction: { status: "image_only" },
    minCoverageThreshold: MIN_ASSESSMENT_COVERAGE,
  });
  assert.equal(resCriticalFail.score, null);
  assert.equal(resCriticalFail.assessmentStatus, "unreadable");

  // 4. Zero assessable weight -> safe 0 coverage, null score (no NaN)
  const resZero = aggregateCompatibilityChecks({
    checks: [
      {
        id: "u1",
        category: CATEGORY_META.READING_ORDER_LAYOUT.id,
        maxWeight: 10,
        earnedPoints: 0,
        status: STATUS.UNVERIFIED,
        evidence: "u",
        explanation: "u",
      },
    ],
    criticalExtractionPassed: true,
  });
  assert.equal(resZero.assessmentCoverage, 0);
  assert.equal(resZero.score, null);
  assert.equal(resZero.assessmentStatus, "insufficient_evidence");
});
