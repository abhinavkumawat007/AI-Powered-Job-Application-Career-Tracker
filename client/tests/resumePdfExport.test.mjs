import test from "node:test";
import assert from "node:assert/strict";

import {
  buildResumePreviewModel,
} from "../src/lib/resumePreviewModel.js";
import { createDefaultTemplateSettings } from "../src/lib/resumeTemplateSchema.js";
import {
  splitGraphemes,
  wrapSingleParagraphLine,
  planResumePdfPages,
} from "../src/lib/resumePdfLayout.js";
import {
  generateResumePdfBytes,
  PdfExportError,
} from "../src/lib/resumePdfExport.js";
import {
  findUnsupportedModelCharacters,
  getRenderingLimitationForCodePoint,
} from "../src/lib/resumePdfFonts.js";
import {
  buildSafePdfFilename,
  cloneImmutableDraftSnapshot,
  exportResumeDraftToPdf,
  triggerPdfBlobDownload,
} from "../src/lib/resumePdfDownload.js";

function createFullSyntheticDraft(overrides = {}) {
  return {
    title: "Principal Software Engineer — Resume",
    templateSettings: createDefaultTemplateSettings(),
    personalInfo: {
      fullName: "José García-Łukasz",
      professionalTitle: "Full-Stack & Systems Engineer",
      email: "jose.garcia@example.com",
      phone: "+91-9000000001",
      location: "Bengaluru, India",
      linkedin: "https://linkedin.com/in/jose-garcia-dev",
      github: "https://github.com/jose-garcia-dev",
      portfolio: "https://josegarcia.example.com",
      additionalLinks: [
        { id: "lnk_1", label: "Research", url: "https://example.org/papers/systems" },
      ],
    },
    summary:
      "Systems engineer building C++, C#, Node.js, and Array<T> services where latency ≤ 12ms and throughput >= 50k req/s.\nMaintains strict deterministic parsing across distributed workflows.",
    education: [
      {
        id: "edu_1",
        institution: "National Institute of Technology",
        degree: "B.Tech",
        fieldOfStudy: "Computer Science",
        location: "Pune",
        startDate: "2020-08",
        endDate: "2024-05",
        academicScore: "9.1 CGPA",
        description: "Coursework: Distributed Systems, Algorithms, Database Internals.",
      },
    ],
    technicalSkills: [
      {
        id: "skl_1",
        category: "Languages & Runtimes",
        items: ["C++", "C#", "JavaScript", "TypeScript", "Node.js", "SQL"],
      },
      {
        id: "skl_2",
        category: "Frameworks & Data",
        items: ["React.js", "Express.js", "MongoDB", "PostgreSQL"],
      },
    ],
    experience: [
      {
        id: "exp_1",
        organization: "Acme Cloud Systems",
        role: "Software Engineer",
        employmentType: "Full-time",
        location: "Bengaluru",
        startDate: "2024-06",
        currentlyWorking: true,
        bullets: [
          "Engineered Array<T> batching kernel reducing p99 queue latency ≤ 15ms across 12 microservices.",
          "Hardened OAuth2 & JWT session verification with zero breaking schema regressions.",
        ],
      },
    ],
    projects: [
      {
        id: "prj_1",
        projectName: "VectorIndex Engine",
        technologies: ["C++", "Node.js", "PostgreSQL"],
        repositoryUrl: "https://github.com/jose-garcia-dev/vector-index",
        liveUrl: "https://vector-index.example.com",
        startDate: "2024-01",
        endDate: "2024-04",
        bullets: [
          "Built lock-free ring buffers with complexity O(n log n) and deterministic test fixtures.",
        ],
      },
    ],
    certifications: [
      {
        id: "crt_1",
        certificationName: "AWS Certified Developer — Associate",
        issuer: "Amazon Web Services",
        credentialId: "AWS-DEV-2025-8812",
        issueDate: "2025-01",
        credentialUrl: "https://aws.amazon.com/verification/8812",
      },
    ],
    achievements: [
      { id: "ach_1", text: "Winner of Smart Systems Hackathon (1st among 120 teams)" },
    ],
    languages: [
      { id: "lng_1", name: "English", proficiency: "Fluent" },
      { id: "lng_2", name: "Spanish", proficiency: "Native" },
    ],
    customSections: [
      {
        id: "sec_custom_1",
        title: "Publications",
        items: [
          {
            id: "cit_1",
            heading: "Deterministic Parsing Pipelines",
            subheading: "Systems Engineering Symposium",
            dateLabel: "2025",
            description: "Evaluated boundary-safe AST analyzers cleanly.",
            bullets: ["Achieved 100% deterministic parity across Linux & macOS runners."],
          },
        ],
      },
    ],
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
        "sec_custom_1",
      ],
      hiddenSections: [],
      customTitles: {},
    },
    ...overrides,
  };
}

test("PDF export blocks empty drafts, hidden-all drafts, and invalid templateSettings cleanly", async () => {
  await assert.rejects(
    () => generateResumePdfBytes(null),
    (err) => err instanceof PdfExportError && err.code === "EMPTY_DRAFT"
  );

  const emptyDraft = {
    title: "Blank",
    templateSettings: createDefaultTemplateSettings(),
    personalInfo: {},
    summary: "",
  };
  await assert.rejects(
    () => generateResumePdfBytes(emptyDraft),
    (err) => err instanceof PdfExportError && err.code === "EMPTY_DRAFT"
  );

  const invalidFmt = createFullSyntheticDraft({
    templateSettings: { ...createDefaultTemplateSettings(), fontSize: 18 },
  });
  await assert.rejects(
    () => generateResumePdfBytes(invalidFmt),
    (err) => err instanceof PdfExportError && err.code === "INVALID_TEMPLATE_SETTINGS"
  );

  const allHidden = createFullSyntheticDraft({
    personalInfo: {},
    sectionMeta: {
      order: ["summary", "education", "experience"],
      hiddenSections: [
        "summary",
        "education",
        "technicalSkills",
        "experience",
        "projects",
        "certifications",
        "achievements",
        "languages",
        "sec_custom_1",
      ],
      customTitles: {},
    },
  });
  await assert.rejects(
    () => generateResumePdfBytes(allHidden),
    (err) => err instanceof PdfExportError && err.code === "EMPTY_DRAFT"
  );
});

test("PDF export blocks unsupported characters/scripts loudly instead of corrupting text", async () => {
  const cjkDraft = createFullSyntheticDraft({
    summary: "Built distributed pipelines for 中文 analytics services.",
  });
  await assert.rejects(
    () => generateResumePdfBytes(cjkDraft),
    (err) =>
      err instanceof PdfExportError &&
      err.code === "UNSUPPORTED_CHARACTERS" &&
      err.message.includes("中文".slice(0, 1))
  );

  const emojiDraft = createFullSyntheticDraft({
    summary: "Delivered reliable cloud releases 🚀 with clean tests.",
  });
  await assert.rejects(
    () => generateResumePdfBytes(emojiDraft),
    (err) => err instanceof PdfExportError && err.code === "UNSUPPORTED_CHARACTERS"
  );

  // Hebrew RTL has glyphs in Liberation Sans, so blocking proves rendering-limitation detection is independent of glyph existence
  assert.equal(getRenderingLimitationForCodePoint("א".codePointAt(0))?.reasonCategory, "rendering_limitation");
  const hebrewDraft = createFullSyntheticDraft({
    summary: "Experienced in שלום distributed services.",
  });
  await assert.rejects(
    () => generateResumePdfBytes(hebrewDraft),
    (err) =>
      err instanceof PdfExportError &&
      err.code === "UNSUPPORTED_CHARACTERS" &&
      Array.isArray(err.details) &&
      err.details.some((f) => f.reasonCategory === "rendering_limitation" && /Hebrew/i.test(f.script))
  );

  // Verify actual font-face separation across regular, bold, and italic
  const sampleModel = buildResumePreviewModel(createFullSyntheticDraft({
    personalInfo: { fullName: "Ada Lovelace", professionalTitle: "Engineer", email: "a@example.com" },
    education: [{ id: "e1", institution: "MIT", degree: "B.S.", fieldOfStudy: "Math" }],
  }));
  const mockFaces = {
    regular: { postscriptName: "Mock-Regular", hasGlyphForCodePoint: () => true },
    bold: { postscriptName: "Mock-Bold", hasGlyphForCodePoint: (cp) => cp !== "L".codePointAt(0) },
    italic: { postscriptName: "Mock-Italic", hasGlyphForCodePoint: (cp) => cp !== "M".codePointAt(0) },
  };
  const faceFindings = findUnsupportedModelCharacters(sampleModel, mockFaces);
  assert.ok(faceFindings.some((f) => f.styleKey === "bold" && f.char === "L" && f.reasonCategory === "missing_glyph"));
  assert.ok(faceFindings.some((f) => f.styleKey === "italic" && f.char === "M" && f.reasonCategory === "missing_glyph"));

  // Hidden sections containing unsupported chars do NOT block visible export
  const hiddenUnsupported = createFullSyntheticDraft({
    summary: "Clean Liberation Sans text ≤ 10ms.",
    achievements: [{ id: "ach_h", text: "नमस्ते שלום 中文" }],
    sectionMeta: {
      ...createFullSyntheticDraft().sectionMeta,
      hiddenSections: ["achievements"],
    },
  });
  const okResult = await generateResumePdfBytes(hiddenUnsupported);
  assert.ok(okResult.bytes instanceof Uint8Array);
  assert.ok(okResult.bytes.byteLength > 1000);
  const latin1Pdf = Buffer.from(okResult.bytes).toString("latin1");
  assert.ok(/\/BaseFont\s+\/[A-Z]{6}\+LiberationSans\b/.test(latin1Pdf), "Regular font face must be embedded");
  assert.ok(/\/BaseFont\s+\/[A-Z]{6}\+LiberationSans-Bold\b/.test(latin1Pdf), "Bold font face must be embedded");
  assert.ok(/\/BaseFont\s+\/[A-Z]{6}\+LiberationSans-Italic\b/.test(latin1Pdf), "Italic font face must be embedded");
});

test("Grapheme-safe wrapping handles technical strings, combining diacritics & unbroken URLs", () => {
  const combining = "e\u0301";
  const graphemes = splitGraphemes(`José${combining}`);
  assert.equal(graphemes.length, 5);
  assert.equal(graphemes[4], combining);

  const lines = wrapSingleParagraphLine(
    "https://example.com/very/long/unbroken/path/with/Template<Array<T>>/endpoint",
    120,
    (t) => t.length * 6
  );
  assert.ok(lines.length >= 3);
  for (const l of lines) {
    assert.ok(l.length * 6 <= 120);
  }
  assert.equal(
    lines.join(""),
    "https://example.com/very/long/unbroken/path/with/Template<Array<T>>/endpoint"
  );
});

test("Supports A4/LETTER, all presets, custom off-step values & keeps font size unshrunk", async () => {
  const baseDraft = createFullSyntheticDraft();

  const a4Res = await generateResumePdfBytes({
    ...baseDraft,
    templateSettings: { ...createDefaultTemplateSettings(), pageSize: "A4" },
  });
  assert.equal(a4Res.pageSpec.widthPt, 595.28);
  assert.equal(a4Res.pageSpec.heightPt, 841.89);

  const letterRes = await generateResumePdfBytes({
    ...baseDraft,
    templateSettings: { ...createDefaultTemplateSettings(), pageSize: "LETTER" },
  });
  assert.equal(letterRes.pageSpec.widthPt, 612);
  assert.equal(letterRes.pageSpec.heightPt, 792);

  for (const presetSettings of [
    { pageSize: "A4", fontFamily: "helvetica", fontSize: 9.5, lineSpacing: 1.1, sectionSpacing: 6, marginPreset: "compact", accentColor: "#000000" },
    { pageSize: "A4", fontFamily: "helvetica", fontSize: 10.5, lineSpacing: 1.25, sectionSpacing: 12, marginPreset: "normal", accentColor: "#000000" },
    { pageSize: "A4", fontFamily: "helvetica", fontSize: 11.5, lineSpacing: 1.4, sectionSpacing: 18, marginPreset: "spacious", accentColor: "#000000" },
    { pageSize: "LETTER", fontFamily: "helvetica", fontSize: 10.2, lineSpacing: 1.32, sectionSpacing: 15, marginPreset: "compact", accentColor: "#000000" },
  ]) {
    const res = await generateResumePdfBytes({
      ...baseDraft,
      templateSettings: presetSettings,
    });
    const hdr = new TextDecoder().decode(res.bytes.subarray(0, 8));
    assert.ok(hdr.startsWith("%PDF-1."));
    assert.ok(res.pageCount >= 1);
  }
});

test("Authoritative pagination handles long content, single >1-page entry & empty-heading entries cleanly", async () => {
  const longBullets = Array.from({ length: 42 }, (_, idx) =>
    `Bullet ${idx + 1}: Architected deterministic multi-tenant service pipeline with strict validation, idempotency tokens, and zero schema drift.`
  );
  const longDraft = createFullSyntheticDraft({
    experience: [
      {
        id: "exp_huge",
        organization: "",
        role: "",
        employmentType: "Principal Contract",
        location: "Remote",
        startDate: "2021-01",
        currentlyWorking: true,
        bullets: longBullets,
      },
    ],
  });

  const beforeJson = JSON.stringify(longDraft);
  const res = await generateResumePdfBytes(longDraft);
  assert.equal(JSON.stringify(longDraft), beforeJson, "Draft must not be mutated during export");
  assert.ok(res.pageCount >= 3, `Expected >= 3 pages, got ${res.pageCount}`);

  // Verify layout planner never leaves a trailing empty page and keeps headings attached
  const model = buildResumePreviewModel(longDraft);
  const plan = planResumePdfPages(model, (t, _s, sz) => t.length * sz * 0.52);
  assert.equal(plan.pages[plan.pages.length - 1].hasContent, true);
  assert.ok(plan.pageCount >= 2);
  for (const pg of plan.pages) {
    const ops = pg.ops.filter((o) => o.type === "text");
    const lastOp = ops[ops.length - 1];
    assert.ok(
      lastOp && lastOp.y + lastOp.lineHeightPt <= plan.pageSpec.heightPt - 36 + 0.1,
      "Content must stay within bottom margin"
    );
    // Heading + rule should never be stranded as the final operation on a page
    assert.notEqual(
      pg.ops[pg.ops.length - 1]?.type,
      "rule",
      `Orphaned section heading divider found at bottom of page ${pg.pageNumber}`
    );
  }
});

test("Download coordinator: safe filenames, unsaved snapshot isolation, URL cleanup & session/resume cancellation", async () => {
  assert.equal(
    buildSafePdfFilename("  Senior Backend: C++ / Node*   ", "Fallback"),
    "Senior_Backend_C++_Node.pdf"
  );
  assert.equal(buildSafePdfFilename("", "José García"), "José_García.pdf");
  assert.equal(buildSafePdfFilename("///???", ""), "Resume.pdf");
  assert.equal(buildSafePdfFilename("My_Resume.pdf", ""), "My_Resume.pdf");

  const draft = createFullSyntheticDraft({ title: "Unsaved Draft V2" });
  const snap = cloneImmutableDraftSnapshot(draft);
  snap.title = "Changed Later";
  assert.equal(draft.title, "Unsaved Draft V2");

  // Verify Blob URL lifecycle cleanly revokes URL
  let clickedFilename = "";
  let revokedUrl = "";
  let appendedCount = 0;
  let removedCount = 0;
  const fakeAnchor = {
    href: "",
    download: "",
    rel: "",
    style: {},
    parentNode: null,
    click() {
      clickedFilename = this.download;
    },
  };
  const fakeDoc = {
    createElement: () => fakeAnchor,
    body: {
      appendChild(el) {
        appendedCount += 1;
        el.parentNode = this;
      },
      removeChild(el) {
        removedCount += 1;
        el.parentNode = null;
      },
    },
  };
  const fakeUrl = {
    createObjectURL: () => "blob:http://localhost/test-resume-123",
    revokeObjectURL: (u) => {
      revokedUrl = u;
    },
  };

  triggerPdfBlobDownload({
    bytes: new Uint8Array([37, 80, 68, 70]),
    filename: "Unsaved_Draft_V2.pdf",
    doc: fakeDoc,
    urlApi: fakeUrl,
    revokeDelayMs: 0,
  });
  assert.equal(clickedFilename, "Unsaved_Draft_V2.pdf");
  assert.equal(appendedCount, 1);
  assert.equal(removedCount, 1);
  assert.equal(revokedUrl, "blob:http://localhost/test-resume-123");

  // Session epoch switch mid-export cancels download
  let sessionEpoch = 5;
  let activeResumeId = "res_a";
  let downloadTriggered = false;
  const cancelledByLogout = await exportResumeDraftToPdf({
    draft,
    isDirty: true,
    resumeId: "res_a",
    getSessionEpoch: () => sessionEpoch,
    getActiveResumeId: () => activeResumeId,
    generatePdfFn: async () => {
      sessionEpoch = 6; // User logged out or switched accounts while generating
      return { bytes: new Uint8Array([1, 2, 3]), pageCount: 1, pageSpec: { key: "A4" }, durationMs: 4 };
    },
    downloadFn: () => {
      downloadTriggered = true;
    },
  });
  assert.equal(cancelledByLogout.status, "cancelled");
  assert.equal(downloadTriggered, false);

  // Resume switch mid-export cancels download
  sessionEpoch = 6;
  const cancelledByResumeSwitch = await exportResumeDraftToPdf({
    draft,
    isDirty: true,
    resumeId: "res_a",
    getSessionEpoch: () => sessionEpoch,
    getActiveResumeId: () => activeResumeId,
    generatePdfFn: async () => {
      activeResumeId = "res_b"; // User opened a different draft mid-export
      return { bytes: new Uint8Array([1, 2, 3]), pageCount: 1, pageSpec: { key: "A4" }, durationMs: 4 };
    },
    downloadFn: () => {
      downloadTriggered = true;
    },
  });
  assert.equal(cancelledByResumeSwitch.status, "cancelled");
  assert.equal(downloadTriggered, false);
});
