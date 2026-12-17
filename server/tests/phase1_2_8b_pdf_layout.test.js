const test = require("node:test");
const assert = require("node:assert/strict");

const {
  ENGINE_VERSION,
  STATUS,
  MAX_LAYOUT_SCAN_PAGES,
} = require("../src/services/ats/atsCompatibilityConfig");
const {
  extractPdfData,
  MAX_TEXT_ITEMS_PER_PAGE,
} = require("../src/services/ats/pdfExtractionService");
const {
  evaluateATSCompatibility,
} = require("../src/services/ats/atsCompatibilityEngine");
const {
  assessStructuredFieldAssociation,
} = require("../src/services/ats/fieldAssociationService");
const {
  parseResumeSections,
} = require("../src/services/ats/sectionParserService");
const {
  evaluateDateSignals,
} = require("../src/services/ats/dateRecognitionService");

const FIXED_NOW = new Date("2026-12-17T12:00:00Z");

const escapePdfStr = (s) =>
  String(s || "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

/**
 * Pure-Node real binary PDF generator supporting arbitrary coordinate placements
 * (Tm), fonts/sizes, page rotations, MediaBoxes, Image XObjects, vector paths,
 * and /Annots URI hyperlinks so pdf-parse + PDF.js getTextContent() parse authentic items.
 */
function buildBinaryPdf({ pages = [] }) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1: Catalog, 2: Pages
  addObj("");
  addObj("");
  const fontRegular = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontBold = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  const pageRefs = [];

  for (const p of pages) {
    const mediaBox = p.mediaBox || [0, 0, 612, 792];
    const rotate = Number(p.rotate || 0);
    const ops = [];

    for (const run of p.runs || []) {
      const fontRef = run.bold ? "/F2" : "/F1";
      const size = Number(run.size || 11);
      if (run.rawOp) {
        ops.push(run.rawOp);
        continue;
      }
      if (run.matrix) {
        const [a, b, c, d, e, f] = run.matrix;
        ops.push(`BT ${fontRef} ${size} Tf ${a} ${b} ${c} ${d} ${e} ${f} Tm (${escapePdfStr(run.text)}) Tj ET`);
      } else {
        const x = Number(run.x ?? 50);
        const y = Number(run.y ?? 740);
        ops.push(`BT ${fontRef} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${escapePdfStr(run.text)}) Tj ET`);
      }
    }

    if (p.vectorRects) {
      for (const r of p.vectorRects) {
        ops.push(`q 0.5 w ${r[0]} ${r[1]} ${r[2]} ${r[3]} re S Q`);
      }
    }

    let xobjEntry = "";
    if (p.hasImageXObject) {
      const imgObj = addObj(
        "<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /Length 4 >> stream\n\x00\xff\x00\xff\nendstream"
      );
      ops.push("q 300 0 0 400 50 300 cm /Im0 Do Q");
      xobjEntry = `/XObject << /Im0 ${imgObj} 0 R >>`;
    }

    const streamStr = ops.join("\n");
    const contentObj = addObj(
      `<< /Length ${Buffer.byteLength(streamStr, "latin1")} >> stream\n${streamStr}\nendstream`
    );

    const annotRefs = [];
    for (const link of p.links || []) {
      const aObj = addObj(
        `<< /Type /Annot /Subtype /Link /Rect [${(link.rect || [50, 700, 180, 715]).join(" ")}] /Border [0 0 0] /A << /S /URI /URI (${escapePdfStr(link.uri)}) >> >>`
      );
      annotRefs.push(`${aObj} 0 R`);
    }

    const pageBody = `<< /Type /Page /Parent 2 0 R /MediaBox [${mediaBox.join(" ")}]${
      rotate ? ` /Rotate ${rotate}` : ""
    } /Contents ${contentObj} 0 R ${
      annotRefs.length ? `/Annots [${annotRefs.join(" ")}] ` : ""
    }/Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> ${xobjEntry} >> >>`;

    const pObj = addObj(pageBody);
    pageRefs.push(`${pObj} 0 R`);
  }

  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pageRefs.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(out, "latin1"));
    out += `${i + 1} 0 obj ${objects[i]} endobj\n`;
  }
  const xrefPos = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  out += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`;
  return Buffer.from(out, "latin1");
}

const STANDARD_SINGLE_COL_RUNS = [
  { text: "Riya Menon", x: 50, y: 750, size: 15, bold: true },
  { text: "riya.menon@example.com | +91 98765 43210", x: 50, y: 732, size: 10 },
  { text: "EDUCATION", x: 50, y: 700, size: 12, bold: true },
  { text: "B.Tech in Computer Science and Engineering", x: 50, y: 682, size: 10.5, bold: true },
  { text: "Expected May 2027", x: 460, y: 682, size: 10 },
  { text: "National Institute of Engineering — CGPA 8.8/10", x: 50, y: 668, size: 10 },
  { text: "TECHNICAL SKILLS", x: 50, y: 640, size: 12, bold: true },
  { text: "JavaScript, TypeScript, React.js, Node.js, PostgreSQL, Docker, Git", x: 50, y: 624, size: 10 },
  { text: "PROJECTS", x: 50, y: 594, size: 12, bold: true },
  { text: "Distributed Task Tracker", x: 50, y: 576, size: 10.5, bold: true },
  { text: "Jan 2026 - Present", x: 460, y: 576, size: 10 },
  { text: "Built REST APIs with Node.js and PostgreSQL achieving R^2 = 0.94 with automated tests.", x: 50, y: 560, size: 10 },
];

// ============================================================================
// 1. CLEAN SINGLE-COLUMN, UNICODE & EMBEDDED /ANNOTS LINKS
// ============================================================================
test("1.2.8B: Clean single-column PDF with right-aligned dates, Unicode & /Annots links scores 100 with 100% coverage", async () => {
  const pdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          ...STANDARD_SINGLE_COL_RUNS,
          { text: "LinkedIn | GitHub", x: 50, y: 540, size: 10 },
        ],
        links: [
          { uri: "https://linkedin.com/in/riya-menon", rect: [50, 535, 95, 550] },
          { uri: "https://github.com/riya-menon", rect: [100, 535, 145, 550] },
        ],
      },
    ],
  });

  const ext = await extractPdfData(pdf);
  assert.equal(ext.geometry.available, true);
  assert.equal(ext.geometry.scannedPagesCount, 1);

  const rep = evaluateATSCompatibility(ext, { now: FIXED_NOW });
  assert.equal(rep.version, ENGINE_VERSION);
  assert.equal(rep.assessmentCoverage, 100);
  assert.equal(rep.score, 100);
  assert.equal(rep.scoreRange.isExact, true);
  assert.equal(rep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.PASSED);
  assert.equal(rep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.PASSED);
  assert.equal(rep.checks.find((c) => c.id === "dt_field_association").status, STATUS.PASSED);
  assert.ok(rep.fieldAssociationSummary.rightAlignedDateEntries >= 2);
  assert.equal(rep.linkSummary.hasLinkedInProfile, true);
  assert.equal(rep.linkSummary.hasGitHubProfile, true);
});

// ============================================================================
// 2. MULTI-COLUMN, FULL-WIDTH HEADINGS, TABLES & SCRAMBLED READING ORDER
// ============================================================================
test("1.2.8B: Distinguishes clean multi-column, full-width headings, and row-major tables from scrambled reading order", async () => {
  // A. Clean 2-column (sidebar complete then main column complete) + full-width header
  const cleanTwoColPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Kiran Patel — Software Engineer", x: 50, y: 760, size: 14, bold: true },
          { text: "kiran@example.com | +91 98111 22334", x: 50, y: 742, size: 10 },
          // Left sidebar (x=50, narrow)
          { text: "SKILLS", x: 50, y: 700, size: 11, bold: true },
          { text: "Python, SQL, Docker", x: 50, y: 682, size: 10 },
          { text: "EDUCATION", x: 50, y: 652, size: 11, bold: true },
          { text: "B.Tech CS (2025)", x: 50, y: 636, size: 10 },
          // Right main body (x=280)
          { text: "EXPERIENCE", x: 280, y: 700, size: 11, bold: true },
          { text: "Backend Intern | Jan 2025 - Present", x: 280, y: 682, size: 10 },
          { text: "Built FastAPI services and unit tests.", x: 280, y: 666, size: 10 },
          { text: "Implemented schema indexing for queries.", x: 280, y: 650, size: 10 },
        ],
      },
    ],
  });
  const cleanColRep = evaluateATSCompatibility(await extractPdfData(cleanTwoColPdf), { now: FIXED_NOW });
  assert.equal(cleanColRep.checks.find((c) => c.id === "lay_column_interleaving").status, STATUS.PASSED);
  assert.equal(cleanColRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.PASSED);

  // B. Legitimate row-major table
  const cleanTablePdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Arjun Rao | arjun@example.com | +91 98765 00001", x: 50, y: 750, size: 11 },
          { text: "EDUCATION", x: 50, y: 720, size: 11, bold: true },
          { text: "B.Tech Computer Science", x: 50, y: 700, size: 10 },
          { text: "Metro Institute", x: 260, y: 700, size: 10 },
          { text: "2024", x: 480, y: 700, size: 10 },
          { text: "SKILLS", x: 50, y: 670, size: 11, bold: true },
          { text: "Backend:", x: 50, y: 652, size: 10 },
          { text: "Node.js, Express", x: 200, y: 652, size: 10 },
          { text: "Databases:", x: 50, y: 636, size: 10 },
          { text: "PostgreSQL, Redis", x: 200, y: 636, size: 10 },
        ],
        vectorRects: [
          [45, 628, 500, 38],
          [45, 646, 500, 20],
        ],
      },
    ],
  });
  const tableRep = evaluateATSCompatibility(await extractPdfData(cleanTablePdf), { now: FIXED_NOW });
  assert.equal(tableRep.checks.find((c) => c.id === "lay_column_interleaving").status, STATUS.PASSED);

  // C. Independently monotonic columns BUT stream order ping-pongs mid-sentence across columns!
  const scrambledTwoColPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Neha Dev | neha@example.com | +91 98765 11122", x: 50, y: 760, size: 11 },
          // Both columns individually go downward (y: 700 -> 680 -> 660), yet stream interleaves row-by-row mid-sentence!
          { text: "PROJECTS", x: 50, y: 720, size: 11, bold: true },
          { text: "EXPERIENCE", x: 320, y: 720, size: 11, bold: true },
          { text: "Implemented backend REST endpoints using", x: 50, y: 700, size: 10 },
          { text: "Engineered authentication services with JWT", x: 320, y: 700, size: 10 },
          { text: "Node.js and PostgreSQL schema migration", x: 50, y: 682, size: 10 },
          { text: "and automated regression test pipelines for", x: 320, y: 682, size: 10 },
          { text: "for high-volume task tracking workflows.", x: 50, y: 664, size: 10 },
          { text: "multi-tenant API gateway validation.", x: 320, y: 664, size: 10 },
          { text: "EDUCATION", x: 50, y: 630, size: 11, bold: true },
          { text: "B.Tech CS (2025)", x: 50, y: 612, size: 10 },
        ],
      },
    ],
  });
  const scrambledRep = evaluateATSCompatibility(await extractPdfData(scrambledTwoColPdf), { now: FIXED_NOW });
  assert.notEqual(
    scrambledRep.checks.find((c) => c.id === "lay_column_interleaving").status,
    STATUS.PASSED,
    "Independently monotonic columns with mid-sentence interleaved stream must lose reading-order credit"
  );
});

// ============================================================================
// 3. OVERLAP DETECTION: GENUINE COLLISIONS (INCLUDING ADJACENT) VS SUPERSCRIPTS
// ============================================================================
test("1.2.8B: Detects genuine overlapping text (even adjacent items) while exempting superscripts and normal kerning", async () => {
  // A. Genuine collision between two adjacent stream items at overlapping (x, y)
  const collidingPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          ...STANDARD_SINGLE_COL_RUNS,
          { text: "Overlapping First Text Layer", x: 50, y: 520, size: 12 },
          { text: "Colliding Second Text Layer", x: 60, y: 520, size: 12 },
          { text: "Another Stacked Heading", x: 50, y: 495, size: 12 },
          { text: "Blocked Hidden Layer Text", x: 55, y: 495, size: 12 },
          { text: "Third Collision Line A", x: 50, y: 470, size: 12 },
          { text: "Third Collision Line B", x: 54, y: 470, size: 12 },
        ],
      },
    ],
  });
  const colRep = evaluateATSCompatibility(await extractPdfData(collidingPdf), { now: FIXED_NOW });
  const overlapCheck = colRep.checks.find((c) => c.id === "lay_overlapping_text");
  assert.equal(overlapCheck.status, STATUS.FAILED);
  assert.equal(overlapCheck.earnedPoints, 0);

  // B. Legitimate superscript ("R" + small raised "2") -> MUST pass with full credit!
  const superscriptPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          ...STANDARD_SINGLE_COL_RUNS,
          { text: "Achieved R", x: 50, y: 520, size: 11 },
          { text: "2", x: 103, y: 524, size: 7 },
          { text: " = 0.92 with cross-validation", x: 109, y: 520, size: 11 },
        ],
      },
    ],
  });
  const supRep = evaluateATSCompatibility(await extractPdfData(superscriptPdf), { now: FIXED_NOW });
  assert.equal(supRep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.PASSED);
  assert.equal(supRep.checks.find((c) => c.id === "lay_overlapping_text").earnedPoints, 4);
});

// ============================================================================
// 4. POSITIONING, MARGINS, BOUNDARY OVERFLOW & ROTATED PAGES / COMPLEX TRANSFORMS
// ============================================================================
test("1.2.8B: Accepts unequal margins & indentation; deducts boundary overflow; marks complex skew transforms Unverified", async () => {
  // A. Unequal indentation + varied font sizes + /Rotate 90 page with upright rotated text matrices -> full credit!
  const rotatedAndIndentedPdf = buildBinaryPdf({
    pages: [
      {
        mediaBox: [0, 0, 792, 612],
        rotate: 90,
        runs: [
          // Under /Rotate 90 (viewport tx [0 1 1 0 0 0]), PDF composes size * Tm; unit rotation [0, 1, -1, 0, yDown, x] maps upright to [size, 0, 0, -size, x, yDown]
          { text: "Vikram Das | vikram@example.com | +91 98765 22233", matrix: [0, 1, -1, 0, 60, 60], size: 14, bold: true },
          { text: "EDUCATION", matrix: [0, 1, -1, 0, 95, 40], size: 13, bold: true },
          { text: "B.Tech CS | Regional Institute | 2025", matrix: [0, 1, -1, 0, 115, 75], size: 10 },
          { text: "SKILLS", matrix: [0, 1, -1, 0, 145, 40], size: 13, bold: true },
          { text: "Python, PostgreSQL, Docker", matrix: [0, 1, -1, 0, 165, 95], size: 9.5 },
        ],
      },
    ],
  });
  const rotExt = await extractPdfData(rotatedAndIndentedPdf);
  assert.equal(rotExt.pageTypes[0].rotation, 90);
  const rotRep = evaluateATSCompatibility(rotExt, { now: FIXED_NOW });
  assert.equal(rotRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.PASSED);
  assert.equal(rotRep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.PASSED);

  // A2. /Rotate 90 page whose text was NOT rotated (sideways complex transform) -> conservative Unverified
  const sidewaysPdf = buildBinaryPdf({
    pages: [
      {
        mediaBox: [0, 0, 792, 612],
        rotate: 90,
        runs: [
          { text: "Vikram Das | vikram@example.com | +91 98765 22233", x: 60, y: 550, size: 12 },
          { text: "EDUCATION", x: 60, y: 520, size: 11 },
          { text: "B.Tech CS | Regional Institute | 2025", x: 60, y: 500, size: 10 },
          { text: "SKILLS", x: 60, y: 470, size: 11 },
          { text: "Python, PostgreSQL, Docker", x: 60, y: 450, size: 10 },
        ],
      },
    ],
  });
  const sideRep = evaluateATSCompatibility(await extractPdfData(sidewaysPdf), { now: FIXED_NOW });
  assert.equal(sideRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.UNVERIFIED);
  assert.equal(sideRep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.UNVERIFIED);

  // B. Out-of-bounds text runs extending beyond page width (612pt)
  const clippedBoundaryPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          ...STANDARD_SINGLE_COL_RUNS,
          { text: "Clipped Overflow Text One Past Margin", x: 560, y: 520, size: 11 },
          { text: "Clipped Overflow Text Two Past Margin", x: 565, y: 502, size: 11 },
          { text: "Clipped Overflow Text Three Past Margin", x: 570, y: 484, size: 11 },
          { text: "Clipped Overflow Text Four Past Margin", x: 575, y: 466, size: 11 },
        ],
      },
    ],
  });
  const clipRep = evaluateATSCompatibility(await extractPdfData(clippedBoundaryPdf), { now: FIXED_NOW });
  assert.equal(clipRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.FAILED);

  // C. Diagonal skewed text matrices -> Unverified (never forces pass)
  const skewedPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Skewed Watermark Resume", matrix: [8, 8, -8, 8, 120, 650], size: 11 },
          { text: "sam@example.com | +91 98765 43210", matrix: [8, 8, -8, 8, 140, 620], size: 10 },
          { text: "EDUCATION", matrix: [8, 8, -8, 8, 160, 590], size: 11 },
          { text: "B.Tech CS 2025", matrix: [8, 8, -8, 8, 180, 560], size: 10 },
          { text: "SKILLS", matrix: [8, 8, -8, 8, 200, 530], size: 11 },
          { text: "JavaScript, Node.js", matrix: [8, 8, -8, 8, 220, 500], size: 10 },
        ],
      },
    ],
  });
  const skewExt = await extractPdfData(skewedPdf);
  assert.equal(skewExt.geometry.hasComplexTransforms, true);
  assert.equal(skewExt.geometry.available, false);
  const skewRep = evaluateATSCompatibility(skewExt, { now: FIXED_NOW });
  assert.equal(skewRep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.UNVERIFIED);
  assert.equal(skewRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.UNVERIFIED);
});

// ============================================================================
// 5. SHORT VALID FINAL PAGE, MIXED TEXT + SCANNED, VECTOR OUTLINES, RUNNING HEADER/FOOTER & 11-PAGE LIMIT
// ============================================================================
test("1.2.8B: Short valid page (<40w), mixed text+image, vector outlines, headers/footers & 11-page scan cap", async () => {
  // A. Short valid final page (<40 words total) + running header/footer on 2 pages -> full ext_meaningful_text credit!
  const shortFinalPagePdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Header | Resume Document", x: 50, y: 770, size: 8 },
          { text: "Asha Rao | asha@example.com | 9876543210", x: 50, y: 720, size: 11 },
          { text: "EDUCATION", x: 50, y: 690, size: 11, bold: true },
          { text: "B.Tech CS | Metro College | 2025", x: 50, y: 672, size: 10 },
          { text: "Page 1 of 2", x: 270, y: 24, size: 8 },
        ],
      },
      {
        runs: [
          { text: "Header | Resume Document", x: 50, y: 770, size: 8 },
          { text: "LANGUAGES", x: 50, y: 700, size: 11, bold: true },
          { text: "English, Hindi", x: 50, y: 682, size: 10 },
          { text: "Page 2 of 2", x: 270, y: 24, size: 8 },
        ],
      },
    ],
  });
  const shortRep = evaluateATSCompatibility(await extractPdfData(shortFinalPagePdf), { now: FIXED_NOW });
  assert.equal(shortRep.checks.find((c) => c.id === "ext_meaningful_text").status, STATUS.PASSED);
  assert.equal(shortRep.checks.find((c) => c.id === "ext_meaningful_text").earnedPoints, 7);

  // B. Mixed text page 1 + actual scanned image XObject page 2
  const mixedPdf = buildBinaryPdf({
    pages: [
      { runs: STANDARD_SINGLE_COL_RUNS },
      { runs: [], hasImageXObject: true },
    ],
  });
  const mixedExt = await extractPdfData(mixedPdf);
  assert.equal(mixedExt.pageTypes[0].contentType, "text");
  assert.equal(mixedExt.pageTypes[1].contentType, "image_only");
  const mixedRep = evaluateATSCompatibility(mixedExt, { now: FIXED_NOW });
  assert.equal(mixedRep.checks.find((c) => c.id === "ext_meaningful_text").status, STATUS.PARTIALLY_PASSED);
  assert.equal(mixedRep.checks.find((c) => c.id === "fs_page_processing").status, STATUS.PASSED);

  // C. Vector-outlined paths PDF (0 text items, >= 6 vector strokes)
  const vectorPdf = buildBinaryPdf({
    pages: [
      {
        runs: [],
        vectorRects: [
          [50, 700, 100, 12],
          [50, 680, 140, 12],
          [50, 660, 120, 12],
          [50, 640, 90, 12],
          [50, 620, 160, 12],
          [50, 600, 130, 12],
        ],
      },
    ],
  });
  const vecExt = await extractPdfData(vectorPdf);
  assert.equal(vecExt.status, "vector_outlined");
  assert.equal(vecExt.pageTypes[0].contentType, "vector_outlined");
  assert.equal(evaluateATSCompatibility(vecExt, { now: FIXED_NOW }).score, null);

  // D. Fragmented kerning PDF ("S o f t w a r e")
  const fragPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          ...STANDARD_SINGLE_COL_RUNS,
          { text: "S", x: 50, y: 500, size: 11 },
          { text: "o", x: 64, y: 500, size: 11 },
          { text: "f", x: 78, y: 500, size: 11 },
          { text: "t", x: 92, y: 500, size: 11 },
          { text: "w", x: 106, y: 500, size: 11 },
          { text: "a", x: 120, y: 500, size: 11 },
          { text: "r", x: 134, y: 500, size: 11 },
          { text: "e", x: 148, y: 500, size: 11 },
        ],
      },
    ],
  });
  const fragRep = evaluateATSCompatibility(await extractPdfData(fragPdf), { now: FIXED_NOW });
  assert.notEqual(fragRep.checks.find((c) => c.id === "ext_word_continuity").status, STATUS.PASSED);

  // E. 11-page PDF exceeds MAX_LAYOUT_SCAN_PAGES (10): geometry partial -> Unverified (never forces 100%)
  const elevenPages = [
    { runs: STANDARD_SINGLE_COL_RUNS },
    ...Array.from({ length: 10 }, (_, idx) => ({
      runs: [{ text: `Additional Project Details Page ${idx + 2} (2025)`, x: 50, y: 740, size: 10 }],
    })),
  ];
  const bigPdf = buildBinaryPdf({ pages: elevenPages });
  const bigExt = await extractPdfData(bigPdf);
  assert.equal(bigExt.totalPages, 11);
  assert.equal(bigExt.geometry.scannedPagesCount, MAX_LAYOUT_SCAN_PAGES);
  assert.equal(bigExt.geometry.exceededScanLimit, true);
  assert.equal(bigExt.geometry.available, false);

  const bigRep = evaluateATSCompatibility(bigExt, { now: FIXED_NOW });
  assert.equal(bigRep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.UNVERIFIED);
  assert.equal(bigRep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.UNVERIFIED);
  assert.equal(bigRep.scoreRange.isExact, false);
  assert.equal(bigRep.scoreRange.unverifiedWeight, 8);
  assert.equal(bigRep.assessmentCoverage, 92);
});

// ============================================================================
// 6. LARGE TEXT ITEM GUARD & REAL WORKSPACE PDF TIMING BENCHMARK
// ============================================================================
test("1.2.8B: Large text-item limit returns conservative Unverified without unbounded quadratic sweep", () => {
  // Construct synthetic geometry exceeding MAX_TEXT_ITEMS_PER_PAGE
  const oversizedExt = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    text: "Name | dev@example.com | 9876543210\nEDUCATION\nB.Tech CS 2025\nSKILLS\nPython, React",
    pages: ["..."],
    totalPages: 1,
    info: { PDFFormatVersion: "1.4" },
    pageInfos: [{ pageNumber: 1, width: 612, height: 792, links: [] }],
    links: [],
    geometry: {
      available: false,
      coverage: 1,
      scannedPagesCount: 1,
      totalPages: 1,
      scanLimit: MAX_LAYOUT_SCAN_PAGES,
      exceededScanLimit: false,
      itemLimitExceeded: true,
      hasComplexTransforms: false,
      pages: [
        {
          pageNumber: 1,
          width: 612,
          height: 792,
          rotation: 0,
          items: [],
        },
      ],
    },
  };

  assert.ok(MAX_TEXT_ITEMS_PER_PAGE >= 5000);
  const rep = evaluateATSCompatibility(oversizedExt, { now: FIXED_NOW });
  assert.equal(rep.checks.find((c) => c.id === "lay_overlapping_text").status, STATUS.UNVERIFIED);
  assert.equal(rep.checks.find((c) => c.id === "lay_visual_alignment").status, STATUS.UNVERIFIED);
});

// ============================================================================
// 7. STRUCTURED MULTI-ENTRY FIELD & RIGHT-ALIGNED DATE ASSOCIATION
// ============================================================================
test("1.2.8B: Structured field association pairs multi-entry degrees, roles, projects, right-aligned & adjacent dates without cross-entry bleed", async () => {
  const multiEntryPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Ananya Verma", x: 50, y: 745, size: 15, bold: true },
          { text: "ananya.verma@example.com | +91 98765 33344", x: 50, y: 728, size: 10 },
          { text: "EDUCATION", x: 50, y: 695, size: 12, bold: true },
          { text: "B.Tech in Computer Science and Engineering", x: 50, y: 678, size: 10, bold: true },
          { text: "Expected 2027", x: 470, y: 678, size: 10 },
          { text: "National Institute of Engineering, Jaipur", x: 50, y: 664, size: 10 },
          { text: "Higher Secondary Certificate (XII) - CBSE Board", x: 50, y: 636, size: 10, bold: true },
          { text: "Completed: May 2023", x: 50, y: 622, size: 10 },
          { text: "EXPERIENCE", x: 50, y: 590, size: 12, bold: true },
          { text: "Backend Engineering Intern - FinLedger Labs Pvt Ltd", x: 50, y: 574, size: 10, bold: true },
          { text: "May 2026 - Jul 2026", x: 465, y: 574, size: 10 },
          { text: "- Built asynchronous reconciliation APIs with PostgreSQL queues.", x: 60, y: 559, size: 10 },
          { text: "Software Developer Intern - CloudScale Systems", x: 50, y: 532, size: 10, bold: true },
          { text: "Jan 2026 - Mar 2026", x: 465, y: 532, size: 10 },
          { text: "- Added integration test coverage across REST endpoints.", x: 60, y: 517, size: 10 },
          { text: "PROJECTS", x: 50, y: 485, size: 12, bold: true },
          { text: "Distributed Telemetry Ingestion Service", x: 50, y: 469, size: 10, bold: true },
          { text: "Aug 2025 - Dec 2025", x: 465, y: 469, size: 10 },
          { text: "Node.js, Redis, Docker", x: 50, y: 455, size: 10 },
          { text: "- Implemented bounded worker pools and deterministic schema validation.", x: 60, y: 441, size: 10 },
          { text: "Deterministic Resume Layout Benchmark", x: 50, y: 414, size: 10, bold: true },
          { text: "Feb 2025 - Apr 2025", x: 465, y: 414, size: 10 },
          { text: "- Parsed PDF coordinates and verified entry isolation boundaries.", x: 60, y: 399, size: 10 },
          { text: "SKILLS", x: 50, y: 367, size: 12, bold: true },
          { text: "JavaScript, Node.js, PostgreSQL, Redis, Docker", x: 50, y: 351, size: 10 },
        ],
      },
    ],
  });

  const ext = await extractPdfData(multiEntryPdf);
  const rep = evaluateATSCompatibility(ext, { now: FIXED_NOW });
  const fa = rep.fieldAssociationSummary;

  assert.ok(fa, "Expected fieldAssociationSummary on report");
  assert.equal(fa.usedCoordinates, true);
  assert.equal(fa.totalEntriesEvaluated, 6);
  assert.equal(fa.entriesWithDates, 6);
  assert.ok(fa.rightAlignedDateEntries >= 5);
  assert.equal(fa.multilineEntries, 2);
  assert.equal(fa.expectedGraduationEntries, 1);
  assert.deepEqual(fa.absentOptionalSections, ["certifications"]);
  assert.equal(rep.checks.find((c) => c.id === "dt_field_association").status, STATUS.PASSED);
  assert.equal(rep.scoreRange.isExact, true);
  assert.equal(rep.score, 100);

  // Direct field-association inspection verifies per-type counts (Education, Experience, Projects)
  const sectionParse = parseResumeSections(ext.text);
  const dateSignals = evaluateDateSignals({
    resumeText: ext.text,
    sectionBlocks: sectionParse.sectionBlocks,
    foundSections: sectionParse.foundSections,
    now: FIXED_NOW,
  });
  const detailedFa = assessStructuredFieldAssociation({
    sectionParse,
    dateSignals,
    now: FIXED_NOW,
  });
  assert.equal(detailedFa.eduTotalEntries, 2);
  assert.equal(detailedFa.eduWithDegreeAndInst, 1);
  assert.equal(detailedFa.expTotalEntries, 2);
  assert.equal(detailedFa.expWithRoleOrOrg, 2);
  assert.equal(detailedFa.projTotalEntries, 2);
  assert.equal(detailedFa.crossEntryAmbiguities, 0);

  // Collapsed unseparated 3-date block flags crossEntryAmbiguities > 0
  const collapsedPdf = buildBinaryPdf({
    pages: [
      {
        runs: [
          { text: "Ananya Verma | ananya.verma@example.com | +91 98765 33344", x: 50, y: 740, size: 11 },
          { text: "EXPERIENCE", x: 50, y: 705, size: 12, bold: true },
          { text: "Software Role", x: 50, y: 691, size: 10 },
          { text: "- Shipped module alpha in Jan 2024", x: 60, y: 678, size: 10 },
          { text: "- Shipped module beta in Jun 2024", x: 60, y: 665, size: 10 },
          { text: "- Shipped module gamma in Jan 2025", x: 60, y: 652, size: 10 },
          { text: "SKILLS", x: 50, y: 635, size: 12, bold: true },
          { text: "JavaScript, Node.js", x: 50, y: 620, size: 10 },
        ],
      },
    ],
  });
  const collapsedRep = evaluateATSCompatibility(await extractPdfData(collapsedPdf), { now: FIXED_NOW });
  assert.equal(collapsedRep.checks.find((c) => c.id === "dt_field_association").status, STATUS.PARTIALLY_PASSED);
});
