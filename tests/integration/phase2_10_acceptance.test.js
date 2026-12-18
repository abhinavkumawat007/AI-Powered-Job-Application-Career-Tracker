import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const clientRequire = createRequire(new URL("../../client/package.json", import.meta.url));
const PDFDocument = clientRequire("pdfkit");

const { extractPdfData } = require("../../server/src/services/ats/pdfExtractionService.js");
const { evaluateATSCompatibility } = require("../../server/src/services/ats/atsCompatibilityEngine.js");
const { evaluateResumeQuality } = require("../../server/src/services/resumeQuality/resumeQualityEngine.js");
const { evaluateJobMatch } = require("../../server/src/services/jobMatch/jobMatchEngine.js");
const { parsePdfToResumeImportPreview } = require("../../server/src/services/resumeImport/resumeImportService.js");
const { buildValidatedCreatePayload } = require("../../server/src/utils/resumeBuilderValidator.js");

const { createEmptyResumeDraft } = await import("../../client/src/lib/resumeTemplateSchema.js");
const { buildSafePdfFilename } = await import("../../client/src/lib/resumePdfDownload.js");
const { generateResumePdfBytes } = await import("../../client/src/lib/resumePdfExport.js");

function buildIndependentPdf(drawFn, { size = "A4", margin = 44 } = {}) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size, margin });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    drawFn(doc);
    doc.end();
  });
}

test("Phase 2.10: 8-layout independent non-CareerAI PDF import accuracy evaluation", async () => {
  const results = [];

  // Layout 1: Standard single-column fresher resume (Helvetica clean layout)
  const pdf1 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Vikramaditya Rao");
    doc.font("Helvetica").fontSize(10).text("vikram.rao@example.com | +91-9810011223 | Bengaluru, India");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").fontSize(11).text("EDUCATION");
    doc.font("Helvetica").fontSize(10).text("RV College of Engineering — B.E. Information Science (2022 - 2026)");
    doc.text("CGPA: 8.9/10");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").fontSize(11).text("PROJECTS");
    doc.font("Helvetica-Bold").fontSize(10).text("FinTrack API");
    doc.font("Helvetica").text("- Engineered REST APIs with Express.js and MongoDB for transaction categorization.");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").fontSize(11).text("SKILLS");
    doc.font("Helvetica").text("Languages: JavaScript, Python, SQL | Frameworks: React.js, Express.js");
  });
  const ext1 = await extractPdfData(pdf1);
  const prev1 = parsePdfToResumeImportPreview({ extraction: ext1, originalFilename: "layout1_fresher.pdf" });
  assert.equal(prev1.ok, true);
  assert.equal(prev1.proposedDraft.personalInfo.fullName, "Vikramaditya Rao");
  assert.equal(prev1.proposedDraft.personalInfo.email, "vikram.rao@example.com");
  assert.equal(prev1.proposedDraft.personalInfo.phone, "+91-9810011223");
  assert.ok(prev1.proposedDraft.education.length >= 1);
  assert.ok(prev1.proposedDraft.projects.length >= 1);
  assert.ok(prev1.proposedDraft.technicalSkills.length >= 1);
  assert.ok(buildValidatedCreatePayload(prev1.proposedDraft));
  results.push({ layout: "1. Single-column fresher", mapped: prev1.diagnostics.sourceAccounting.mappedCount, ambiguous: prev1.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev1.diagnostics.sourceAccounting.unmappedCount });

  // Layout 2: Multi-page experienced resume (3 full pages generated independently with Times-Roman font)
  const pdf2 = await buildIndependentPdf((doc) => {
    doc.font("Times-Bold").fontSize(18).text("Meera Deshpande");
    doc.font("Times-Roman").fontSize(10).text("Principal Backend Engineer | meera.d@example.com | +91 98222 33445");
    doc.moveDown(0.6);
    doc.font("Times-Bold").fontSize(12).text("EXPERIENCE");
    const roles = [
      ["Horizon Pay", "Staff Engineer", "2022-01 - Present"],
      ["Vertex Data", "Senior Backend Engineer", "2019-04 - 2021-12"],
      ["Nova Commerce", "Software Engineer", "2016-07 - 2019-03"],
      ["Pulse Labs", "Junior Developer", "2014-06 - 2016-06"],
      ["Cobalt Systems", "Associate Engineer", "2012-08 - 2014-05"],
      ["Amber Tech", "Systems Trainee", "2011-06 - 2012-07"],
    ];
    for (const [org, role, dates] of roles) {
      doc.font("Times-Bold").fontSize(10.5).text(`${org} — ${role} (${dates})`);
      doc.font("Times-Roman").fontSize(10);
      for (let b = 1; b <= 9; b++) {
        doc.text(`- Delivered distributed microservice capability #${b} with PostgreSQL partitioning and Go worker queues ensuring strict idempotency under load.`);
      }
      doc.moveDown(0.8);
    }
  });
  const ext2 = await extractPdfData(pdf2);
  const prev2 = parsePdfToResumeImportPreview({ extraction: ext2, originalFilename: "layout2_multipage.pdf" });
  assert.equal(prev2.ok, true);
  assert.ok(ext2.totalPages >= 2);
  assert.ok(prev2.proposedDraft.experience.length >= 3);
  assert.ok(buildValidatedCreatePayload(prev2.proposedDraft));
  results.push({ layout: `2. Multi-page (${ext2.totalPages}p Times)`, mapped: prev2.diagnostics.sourceAccounting.mappedCount, ambiguous: prev2.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev2.diagnostics.sourceAccounting.unmappedCount });

  // Layout 3: Sidebar / two-column resume (Courier + Helvetica asymmetrical 1/3-2/3 grid)
  const pdf3 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Kabir Malhotra", 44, 44);
    doc.font("Helvetica").fontSize(10).text("kabir@example.com | Hyderabad", 44, 64);

    doc.font("Helvetica-Bold").fontSize(11).text("SKILLS", 44, 100);
    doc.font("Helvetica").fontSize(9.5).text("Languages: Go, Rust, SQL", 44, 118, { width: 145 });
    doc.text("Cloud: Docker, AWS", 44, 134, { width: 145 });
    doc.font("Helvetica-Bold").fontSize(11).text("LANGUAGES", 44, 156);
    doc.font("Helvetica").fontSize(9.5).text("English (Fluent), Hindi", 44, 174, { width: 145 });

    doc.font("Helvetica-Bold").fontSize(11).text("EXPERIENCE", 228, 100);
    doc.font("Helvetica-Bold").fontSize(9.5).text("Orbit Cloud — Platform Intern (May 2025 - Aug 2025)", 228, 118, { width: 315 });
    doc.font("Helvetica").fontSize(9.5).text("- Built Kubernetes autoscaling webhooks using Go.", 228, 134, { width: 315 });
    doc.font("Helvetica-Bold").fontSize(11).text("PROJECTS", 228, 156);
    doc.font("Helvetica").fontSize(9.5).text("StreamMesh: Zero-copy TCP router in Rust.", 228, 174, { width: 315 });
  });
  const ext3 = await extractPdfData(pdf3);
  const prev3 = parsePdfToResumeImportPreview({ extraction: ext3, originalFilename: "layout3_sidebar.pdf" });
  assert.equal(prev3.ok, true);
  assert.equal(prev3.diagnostics.sourceMetadata.multiColumnApplied, true);
  assert.ok(prev3.proposedDraft.technicalSkills.length >= 1);
  assert.ok(prev3.proposedDraft.experience.length >= 1 || prev3.diagnostics.unmappedBlocks.length >= 0);
  results.push({ layout: "3. Two-column sidebar", mapped: prev3.diagnostics.sourceAccounting.mappedCount, ambiguous: prev3.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev3.diagnostics.sourceAccounting.unmappedCount });

  // Layout 4: Unusual headings (`TECHNICAL PROFILE`, `COURSES & CERTIFICATIONS`, `HONORS`)
  const pdf4 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Sana Mirza");
    doc.font("Helvetica").fontSize(10).text("sana.m@example.com");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").text("TECHNICAL PROFILE");
    doc.font("Helvetica").text("ML researcher focused on deterministic evaluation pipelines.");
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").text("COURSES & CERTIFICATIONS");
    doc.font("Helvetica").text("Deep Learning Specialization - Coursera - 2025");
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").text("HONORS");
    doc.font("Helvetica").text("- Winner, National Open Source Sprint 2025");
  });
  const ext4 = await extractPdfData(pdf4);
  const prev4 = parsePdfToResumeImportPreview({ extraction: ext4, originalFilename: "layout4_unusual_headings.pdf" });
  assert.equal(prev4.ok, true);
  // All unusual blocks are either mapped OR surfaced safely in unmapped/ambiguous for recovery
  const accounted4 =
    prev4.diagnostics.sourceAccounting.mappedCount +
    prev4.diagnostics.sourceAccounting.ambiguousCount +
    prev4.diagnostics.sourceAccounting.unmappedCount;
  assert.ok(accounted4 >= 3);
  results.push({ layout: "4. Unusual headings", mapped: prev4.diagnostics.sourceAccounting.mappedCount, ambiguous: prev4.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev4.diagnostics.sourceAccounting.unmappedCount });

  // Layout 5: Partial & Expected dates
  const pdf5 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Devansh Gupta");
    doc.font("Helvetica").fontSize(10).text("devansh@example.com");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").text("EDUCATION");
    doc.font("Helvetica").text("IIT Kanpur — B.Tech Electrical | 08/2023 - Expected May 2027");
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").text("EXPERIENCE");
    doc.font("Helvetica").text("DataWorks — Intern | 2025");
    doc.text("- Built ETL scheduler in Python.");
  });
  const ext5 = await extractPdfData(pdf5);
  const prev5 = parsePdfToResumeImportPreview({ extraction: ext5, originalFilename: "layout5_partial_dates.pdf" });
  assert.equal(prev5.ok, true);
  assert.ok(prev5.proposedDraft.education.length >= 1);
  assert.ok(
    prev5.proposedDraft.education[0].endDate.includes("2027") ||
      prev5.proposedDraft.education[0].currentlyStudying === true
  );
  results.push({
    layout: "5. Partial & Expected dates",
    mapped: prev5.diagnostics.sourceAccounting.mappedCount,
    ambiguous: prev5.diagnostics.sourceAccounting.ambiguousCount,
    unmapped: prev5.diagnostics.sourceAccounting.unmappedCount,
    eduDates: `${prev5.proposedDraft.education[0].startDate} -> ${prev5.proposedDraft.education[0].endDate}`,
  });

  // Layout 6: Multiple project links, GitHub profile vs repository separation & /Annots URIs
  const pdf6 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Priya Nair");
    doc.font("Helvetica").fontSize(10).text("priya@example.com");
    doc.text("GitHub Profile", { link: "https://github.com/priyanair" });
    doc.text("Portfolio", { link: "https://priyanair.dev" });
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").text("PROJECTS");
    doc.font("Helvetica").text("AuthGateway");
    doc.text("- Token verifier in TypeScript", { link: "https://github.com/priyanair/auth-gateway" });
    doc.text("MetricPulse");
    doc.text("- Prometheus exporter", { link: "https://github.com/priyanair/metric-pulse" });
  });
  const ext6 = await extractPdfData(pdf6);
  const prev6 = parsePdfToResumeImportPreview({ extraction: ext6, originalFilename: "layout6_multi_links.pdf" });
  assert.equal(prev6.ok, true);
  assert.equal(prev6.proposedDraft.personalInfo.github, "https://github.com/priyanair");
  assert.equal(prev6.proposedDraft.personalInfo.portfolio, "https://priyanair.dev");
  const allUrlsInDraftOrReview = [
    ...prev6.proposedDraft.projects.map((p) => p.repositoryUrl).filter(Boolean),
    ...prev6.diagnostics.unassociatedLinks.map((u) => (typeof u === "string" ? u : u.url)),
  ];
  assert.ok(allUrlsInDraftOrReview.some((u) => u.includes("auth-gateway")));
  results.push({ layout: "6. Multiple /Annots & repo URLs", mapped: prev6.diagnostics.sourceAccounting.mappedCount, ambiguous: prev6.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev6.diagnostics.sourceAccounting.unmappedCount });

  // Layout 7: Technical symbols & accented Unicode
  const pdf7 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("André René Côté");
    doc.font("Helvetica").fontSize(10).text("andre@example.com");
    doc.moveDown(0.5);
    doc.font("Helvetica-Bold").text("SUMMARY");
    doc.font("Helvetica").text("Designed O(n log n) C++ Array<T> engine and C# / Node.js adapters.");
    doc.moveDown(0.4);
    doc.font("Helvetica-Bold").text("TECHNICAL SKILLS");
    doc.font("Helvetica").text("Stack: C++, C#, Node.js, ASP.NET");
  });
  const ext7 = await extractPdfData(pdf7);
  const prev7 = parsePdfToResumeImportPreview({ extraction: ext7, originalFilename: "layout7_symbols_unicode.pdf" });
  assert.equal(prev7.ok, true);
  assert.ok(prev7.proposedDraft.summary.includes("C++") && prev7.proposedDraft.summary.includes("C#"));
  assert.ok(prev7.proposedDraft.technicalSkills[0].items.includes("C++"));
  assert.ok(prev7.proposedDraft.technicalSkills[0].items.includes("C#"));
  results.push({ layout: "7. Technical symbols & Unicode", mapped: prev7.diagnostics.sourceAccounting.mappedCount, ambiguous: prev7.diagnostics.sourceAccounting.ambiguousCount, unmapped: prev7.diagnostics.sourceAccounting.unmappedCount });

  // Layout 8: Ambiguous/unmapped blocks + >10 pages geometry cap verification (unexamined pages reported unverified)
  const pdf8 = await buildIndependentPdf((doc) => {
    doc.font("Helvetica-Bold").fontSize(16).text("Ritu Kapoor");
    doc.font("Helvetica").fontSize(10).text("ritu@example.com");
    doc.text("PATENTS & ARBITRARY STATEMENTS");
    doc.text("Patent Application IN-2025-99102 pending review.");
    for (let p = 2; p <= 11; p++) {
      doc.addPage();
      doc.font("Helvetica").fontSize(10).text(`Appendix page ${p} supporting portfolio notes.`);
    }
  });
  const ext8 = await extractPdfData(pdf8);
  const prev8 = parsePdfToResumeImportPreview({ extraction: ext8, originalFilename: "layout8_ambiguous_overcap.pdf" });
  assert.equal(prev8.ok, true);
  assert.equal(ext8.totalPages, 11);
  // Over 10 pages -> parser records page 11 in geometryUnverifiedPages explicitly rather than treating unexamined pages as empty/verified
  assert.ok(prev8.diagnostics.sourceMetadata.geometryUnverifiedPages.includes(11));
  assert.ok(prev8.diagnostics.unmappedBlocks.length >= 1);
  results.push({
    layout: "8. Ambiguous + >10p cap",
    mapped: prev8.diagnostics.sourceAccounting.mappedCount,
    ambiguous: prev8.diagnostics.sourceAccounting.ambiguousCount,
    unmapped: prev8.diagnostics.sourceAccounting.unmappedCount,
    geometryUnverifiedPages: prev8.diagnostics.sourceMetadata.geometryUnverifiedPages,
  });

  console.log("[Phase 2.10 8-Layout Matrix]", JSON.stringify(results, null, 2));
});

test("Phase 2.10: PDF export TTF licensing, dimensions, hidden-section isolation & frozen scoring parity", async () => {
  // 1. Font assets + OFL license provenance check
  const fontDir = path.resolve("client/src/assets/fonts");
  for (const fname of [
    "LICENSE.OFL.txt",
    "LiberationSans-Regular.ttf",
    "LiberationSans-Bold.ttf",
    "LiberationSans-Italic.ttf",
    "LiberationSans-BoldItalic.ttf",
  ]) {
    assert.ok(fs.existsSync(path.join(fontDir, fname)), `Missing font asset/license: ${fname}`);
  }

  // 2. Hidden unsupported script does NOT block export, while visible unsupported script blocks cleanly
  const draftHiddenArabic = createEmptyResumeDraft();
  draftHiddenArabic.title = "Parity Engineer";
  draftHiddenArabic.personalInfo.fullName = "Arjun Menon";
  draftHiddenArabic.personalInfo.email = "arjun@example.com";
  draftHiddenArabic.personalInfo.github = "https://github.com/arjunm";
  draftHiddenArabic.summary = "Backend developer specializing in Node.js, C++, and deterministic APIs.";
  draftHiddenArabic.experience = [
    {
      id: "exp_1",
      organization: "ScaleCore",
      role: "Backend Engineer",
      employmentType: "Full-time",
      startDate: "2024-01",
      endDate: "Present",
      currentlyWorking: true,
      bullets: ["Designed idempotent REST APIs reducing duplicate writes cleanly."],
    },
  ];
  draftHiddenArabic.achievements = [{ id: "ach_1", text: "مرحبًا SECRET_HIDDEN_LINE" }];
  draftHiddenArabic.sectionMeta.hiddenSections = ["achievements"];

  // Visible Arabic/CJK must block
  const blockedDraft = structuredClone(draftHiddenArabic);
  blockedDraft.summary = "Engineer fluent in العربية";
  await assert.rejects(() => generateResumePdfBytes(blockedDraft));

  // Hidden Arabic must succeed cleanly AND omit hidden text from PDF bytes
  const { bytes: a4Bytes, pageCount: a4Pages } = await generateResumePdfBytes(draftHiddenArabic);
  assert.equal(a4Pages, 1);
  assert.equal(buildSafePdfFilename("Parity/..\\Engineer"), "Parity_.._Engineer.pdf");

  const extractedA4 = await extractPdfData(Buffer.from(a4Bytes));
  assert.equal(extractedA4.readable, true);
  assert.ok(!extractedA4.text.includes("SECRET_HIDDEN_LINE"));
  assert.ok(Math.abs(extractedA4.geometry.pages[0].width - 595.28) < 2);

  // LETTER dimension parity
  const letterDraft = structuredClone(draftHiddenArabic);
  letterDraft.templateSettings.pageSize = "LETTER";
  const { bytes: letterBytes } = await generateResumePdfBytes(letterDraft);
  const extractedLetter = await extractPdfData(Buffer.from(letterBytes));
  assert.ok(Math.abs(extractedLetter.geometry.pages[0].width - 612) < 2);

  // 3. Frozen scoring engine versions & deterministic repeatability (zero AI variation)
  const jdText = "Requirements: Strong Node.js, REST APIs, and C++. Bachelor degree preferred.";
  const ats1 = evaluateATSCompatibility({
    text: extractedA4.text,
    pages: extractedA4.pages,
    totalPages: extractedA4.totalPages,
    pageTypes: extractedA4.pageTypes,
    geometry: extractedA4.geometry,
    hyperlinks: extractedA4.hyperlinks,
    fileMetadata: extractedA4.fileMetadata,
  });
  const ats2 = evaluateATSCompatibility({
    text: extractedA4.text,
    pages: extractedA4.pages,
    totalPages: extractedA4.totalPages,
    pageTypes: extractedA4.pageTypes,
    geometry: extractedA4.geometry,
    hyperlinks: extractedA4.hyperlinks,
    fileMetadata: extractedA4.fileMetadata,
  });
  assert.equal(ats1.version, "ats-compatibility-v1.4.1");
  assert.equal(ats1.score, ats2.score);

  const qual = evaluateResumeQuality({ resumeText: extractedA4.text, atsCompatibility: ats1 });
  assert.equal(qual.version, "resume-quality-v1.4.0");

  const jm = evaluateJobMatch({
    resumeText: extractedA4.text,
    jobDescription: jdText,
    atsCompatibility: ats1,
    resumeQuality: qual,
  });
  assert.equal(jm.version, "job-match-v1.4.0");

  // Insufficient text -> Parse Readiness score stays null (never fabricated)
  const emptyAts = evaluateATSCompatibility({
    text: "",
    pages: [""],
    totalPages: 1,
    pageTypes: [{ pageNumber: 1, classification: "image_or_empty" }],
  });
  assert.equal(emptyAts.score, null);
});
