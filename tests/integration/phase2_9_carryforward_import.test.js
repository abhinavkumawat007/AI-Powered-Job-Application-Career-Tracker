import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const clientRequire = createRequire(new URL("../../client/package.json", import.meta.url));
const PDFDocument = clientRequire("pdfkit");
const { extractPdfData } = require("../../server/src/services/ats/pdfExtractionService.js");
const {
  parsePdfToResumeImportPreview,
} = require("../../server/src/services/resumeImport/resumeImportService.js");
const {
  buildValidatedCreatePayload,
} = require("../../server/src/utils/resumeBuilderValidator.js");

function generatePdfBytes(drawFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 44 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    drawFn(doc);
    doc.end();
  });
}

test("Carry-forward Phase 2.8 check: independently generated single-column & two-column PDF layouts import accurately without inventing facts", async () => {
  // Layout A: Independent classic single-column PDF (right-aligned dates, repo vs profile links, C++/Node.js preservation)
  const classicPdf = await generatePdfBytes((doc) => {
    doc.font("Helvetica-Bold").fontSize(18).text("Rohan Kulkarni");
    doc.font("Helvetica").fontSize(10).text("Backend Systems Engineer");
    doc.text("rohan.k@example.com | +91 98111 22334 | Pune, India");
    doc.text("https://linkedin.com/in/rohank | https://github.com/rohank");
    doc.moveDown(0.7);

    doc.font("Helvetica-Bold").fontSize(12).text("EXPERIENCE");
    const yRole = doc.y;
    doc.font("Helvetica-Bold").fontSize(10).text("CloudScale Labs — Software Engineer", 44, yRole);
    doc.font("Helvetica").text("2023-06 - Present", 420, yRole, { align: "right" });
    doc.text("- Built C++ and Node.js worker pool handling 10k jobs/min; GitHub repo: https://github.com/rohank/worker-pool");
    doc.moveDown(0.6);

    doc.font("Helvetica-Bold").fontSize(12).text("TECHNICAL SKILLS");
    doc.font("Helvetica").fontSize(10).text("Languages: C++, TypeScript, Python");
    doc.moveDown(0.6);

    doc.font("Helvetica-Bold").fontSize(12).text("EDUCATION");
    const yEdu = doc.y;
    doc.font("Helvetica-Bold").text("Pune Institute of Technology — B.Tech CSE", 44, yEdu);
    doc.font("Helvetica").text("Expected May 2027", 410, yEdu, { align: "right" });
  });

  const extractionA = await extractPdfData(classicPdf);
  const previewA = parsePdfToResumeImportPreview({
    extraction: extractionA,
    originalFilename: "independent_classic.pdf",
  });
  assert.equal(previewA.ok, true);
  const pA = previewA.proposedDraft;
  assert.equal(pA.personalInfo.fullName, "Rohan Kulkarni");
  assert.equal(pA.personalInfo.email, "rohan.k@example.com");
  assert.equal(pA.personalInfo.github, "https://github.com/rohank");
  assert.ok(pA.experience.length >= 1);
  assert.equal(pA.experience[0].employmentType, "");
  assert.ok(
    pA.experience[0].bullets.some((b) => b.includes("C++") && b.includes("Node.js"))
  );
  assert.ok(
    pA.technicalSkills.some((g) => g.items.includes("C++")),
    `Expected C++ in technicalSkills, got ${JSON.stringify(pA.technicalSkills)}`
  );
  assert.ok(pA.education.length >= 1);
  assert.equal(
    buildValidatedCreatePayload(pA).templateId,
    "ats-single-column-v1"
  );

  // Layout B: Independent two-column resume PDF (left rail skills/certs, right rail experience/projects)
  const twoColPdf = await generatePdfBytes((doc) => {
    doc.font("Helvetica-Bold").fontSize(17).text("Ananya Sen", 44, 44);
    doc.font("Helvetica").fontSize(10).text("ananya.sen@example.com | Bengaluru", 44, 66);

    // Left column (x: 44..189)
    doc.font("Helvetica-Bold").fontSize(11).text("SKILLS", 44, 100);
    doc.font("Helvetica").fontSize(9.5).text("Languages: Python, SQL", 44, 118, { width: 145 });
    doc.font("Helvetica").fontSize(9.5).text("Backend: FastAPI, Redis", 44, 134, { width: 145 });
    doc.font("Helvetica-Bold").fontSize(11).text("CERTIFICATIONS", 44, 154);
    doc.font("Helvetica").fontSize(9.5).text("AWS Certified Developer - 2025", 44, 172, { width: 145 });

    // Right column (x: 230..540) aligned across same vertical band
    doc.font("Helvetica-Bold").fontSize(11).text("PROJECTS", 230, 100);
    doc.font("Helvetica-Bold").fontSize(9.5).text("Distributed Cache Proxy", 230, 118);
    doc.font("Helvetica").fontSize(9.5).text("- Built async Redis cache layer in FastAPI.", 230, 134, { width: 310 });
    doc.font("Helvetica-Bold").fontSize(9.5).text("Metrics Collector Agent", 230, 154);
    doc.font("Helvetica").fontSize(9.5).text("- Processed 50k telemetry events/sec cleanly.", 230, 172, { width: 310 });
  });

  const extractionB = await extractPdfData(twoColPdf);
  const previewB = parsePdfToResumeImportPreview({
    extraction: extractionB,
    originalFilename: "independent_twocol.pdf",
  });
  assert.equal(previewB.ok, true);
  assert.equal(previewB.diagnostics.sourceMetadata.multiColumnApplied, true);
  const pB = previewB.proposedDraft;
  assert.equal(pB.personalInfo.email, "ananya.sen@example.com");
  assert.ok(pB.technicalSkills.length >= 1);
  assert.ok(pB.certifications.length >= 1);
  assert.equal(pB.certifications[0].certificationName, "AWS Certified Developer");
  assert.equal(pB.certifications[0].issueDate, "2025");
  assert.ok(pB.projects.length >= 1);
  assert.equal(
    buildValidatedCreatePayload(pB).templateId,
    "ats-single-column-v1"
  );
});
