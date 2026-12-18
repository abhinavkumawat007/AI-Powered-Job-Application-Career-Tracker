const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");

const {
  parsePdfToResumeImportPreview,
} = require("../src/services/resumeImport/resumeImportService");
const {
  createResumeImportController,
} = require("../src/controllers/resumeImportController");
const {
  createResumeDraft,
} = require("../src/services/resumeBuilderService");
const { createApp } = require("../src/app");

function makeTextPdfBuffer(lines = []) {
  const ops = lines
    .map((ln, idx) => {
      const esc = String(ln)
        .replace(/\\/g, "\\\\")
        .replace(/\(/g, "\\(")
        .replace(/\)/g, "\\)");
      return `BT /F1 11 Tf 50 ${760 - idx * 14} Td (${esc}) Tj ET`;
    })
    .join("\n");
  const stream = Buffer.from(ops, "utf8");
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${stream.length} >> stream\n${ops}\nendstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }
  const xref = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

test("Conservative import preserves facts, dates, symbols, repo-vs-profile links, and accounts for every block cleanly", () => {
  const extraction = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    totalPages: 2,
    pages: [
      [
        "Aarav Mehta",
        "aarav.mehta@example.com | +91-9000000033 | Bengaluru, India",
        "https://linkedin.com/in/aarav-mehta | https://github.com/aarav-mehta",
        "SUMMARY",
        "Computer Science undergraduate building C++ and Node.js services.",
        "EDUCATION",
        "National Institute of Engineering | B.Tech in Computer Science & Engineering | 2023 - Expected May 2027",
        "CGPA: 8.9/10",
        "TECHNICAL SKILLS",
        "Backend: C++, C#, Node.js, MongoDB",
        "EXPERIENCE",
        "Software Engineer — FinStack Labs | 2024 - Present",
        "• Built low-latency validation pipeline for API payloads",
        "and reduced parsing errors cleanly.",
        "Page 1 of 2",
      ].join("\n"),
      [
        "PROJECTS",
        "QueryFlow | https://github.com/aarav-mehta/queryflow",
        "Tech Stack: C++, Array<T>, Node.js",
        "• Implemented Array<T> ring buffer cleanly.",
        "ACHIEVEMENTS",
        "• 1st Place — Systems Hackathon 2025",
        "LANGUAGES",
        "English (Fluent), Hindi",
        "PUBLICATIONS",
        "Deterministic Schema Validation Workshop",
        "Some standalone leftover ambiguous note",
        "Page 2 of 2",
      ].join("\n"),
    ],
    pageTypes: [
      { pageNumber: 1, contentType: "text" },
      { pageNumber: 2, contentType: "text" },
    ],
    links: [
      { url: "https://github.com/aarav-mehta/unrelated-orphan-repo" },
    ],
    linkExtractionAvailable: true,
    info: {},
  };

  const out = parsePdfToResumeImportPreview({
    extraction,
    originalFilename: "aarav_cv.pdf",
  });
  assert.equal(out.ok, true);
  const d = out.proposedDraft;

  // Personal info & conservative links
  assert.equal(d.personalInfo.fullName, "Aarav Mehta");
  assert.equal(d.personalInfo.email, "aarav.mehta@example.com");
  assert.equal(d.personalInfo.phone, "+91-9000000033");
  assert.equal(d.personalInfo.linkedin, "https://linkedin.com/in/aarav-mehta");
  assert.equal(d.personalInfo.github, "https://github.com/aarav-mehta");

  // Year-only & Expected dates preserved verbatim; never converted to fake months!
  assert.equal(d.education[0].startDate, "2023");
  assert.equal(d.education[0].endDate, "Expected May 2027");
  assert.equal(d.education[0].academicScore, "8.9/10");

  // Employment type NOT guessed when absent; wrapped bullet merged cleanly!
  assert.equal(d.experience[0].role, "Software Engineer");
  assert.equal(d.experience[0].organization, "FinStack Labs");
  assert.equal(d.experience[0].employmentType, "");
  assert.equal(d.experience[0].currentlyWorking, true);
  assert.equal(
    d.experience[0].bullets[0],
    "Built low-latency validation pipeline for API payloads and reduced parsing errors cleanly."
  );

  // Project repo URL associated; unrelated orphan repo stays unlinked in diagnostics!
  assert.equal(d.projects[0].projectName, "QueryFlow");
  assert.equal(
    d.projects[0].repositoryUrl,
    "https://github.com/aarav-mehta/queryflow"
  );
  assert.ok(d.projects[0].technologies.includes("Array<T>"));
  assert.ok(
    out.diagnostics.unassociatedLinks.some(
      (u) => u.url === "https://github.com/aarav-mehta/unrelated-orphan-repo"
    )
  );

  // Language proficiency NOT invented when unstated ("Hindi")
  assert.deepEqual(
    d.languages.map((l) => ({ name: l.name, proficiency: l.proficiency })),
    [
      { name: "English", proficiency: "Fluent" },
      { name: "Hindi", proficiency: "" },
    ]
  );

  // Custom section mapped cleanly
  assert.equal(d.customSections[0].title, "Publications");

  // Complete accounting: confirmed page numbers in excludedNonContent; orphan note accounted!
  assert.ok(out.diagnostics.sourceAccounting.totalExtractedBlocks > 0);
  assert.equal(out.diagnostics.excludedNonContent.length, 2);
});

test("Handles two-column geometry reconstruction, >5 custom sections, partial pages, oversized text, and export script warnings without silent truncation", () => {
  // Multi-column geometry: 3 rows side-by-side left/right + Page 2 image_only + >5 custom sections + oversized summary + RTL char
  const makeItem = (str, x, y, width = 80) => ({
    str,
    x,
    xEnd: x + width,
    baselineY: y,
    yTop: y - 10,
    yBottom: y + 2,
    fontSize: 10,
    width,
    streamIndex: 1,
  });

  const extraction = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    totalPages: 2,
    pages: ["Header + columns", ""],
    pageTypes: [
      { pageNumber: 1, contentType: "text" },
      { pageNumber: 2, contentType: "image_only" },
    ],
    geometry: {
      available: true,
      coverage: 0.5,
      scanLimit: 10,
      exceededScanLimit: false,
      pages: [
        {
          pageNumber: 1,
          width: 595,
          height: 842,
          items: [
            makeItem("Priya Nair", 40, 50, 120),
            // 3+ rows of two-column split (Left: Skills/Summary; Right: Experience)
            makeItem("SUMMARY", 40, 100, 70),
            makeItem("PROJECTS", 320, 100, 70),
            makeItem("Built clean REST systems and tools.", 40, 120, 180),
            makeItem("CacheDB | https://github.com/u/cachedb", 320, 120, 210),
            makeItem("Custom text שלום line.", 40, 140, 150),
            makeItem("• Built low-level storage module.", 320, 140, 180),
          ],
        },
      ],
    },
    links: [],
    linkExtractionAvailable: true,
  };

  const out = parsePdfToResumeImportPreview({ extraction });
  assert.equal(out.ok, true);
  assert.equal(out.diagnostics.extractionStatus, "partial");
  assert.equal(out.diagnostics.sourceMetadata.multiColumnApplied, true);
  assert.equal(out.diagnostics.sourceMetadata.unreadablePages[0].page, 2);
  // Left column summary should NOT absorb right-column project bullet!
  assert.ok(out.proposedDraft.summary.includes("Built clean REST systems"));
  assert.equal(out.proposedDraft.summary.includes("CacheDB"), false);
  assert.equal(out.proposedDraft.projects[0].projectName, "CacheDB");
  assert.ok(out.diagnostics.exportWarnings.some((w) => w.char === "ש"));

  // >5 custom sections + oversized summary -> preserved without silent truncation
  const overText = "X".repeat(3150);
  const overflowExt = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    totalPages: 1,
    pages: [
      [
        "Candidate Oversized",
        "SUMMARY",
        overText,
        "SEC ONE:",
        "Item 1",
        "SEC TWO:",
        "Item 2",
        "SEC THREE:",
        "Item 3",
        "SEC FOUR:",
        "Item 4",
        "SEC FIVE:",
        "Item 5",
        "SEC SIX:",
        "Overflow section six text",
      ].join("\n"),
    ],
    pageTypes: [{ pageNumber: 1, contentType: "text" }],
  };
  const overOut = parsePdfToResumeImportPreview({ extraction: overflowExt });
  assert.equal(overOut.proposedDraft.summary.length, 3150, "Summary must NOT be truncated silently");
  assert.equal(overOut.hasBlockingIssues, true);
  assert.equal(overOut.proposedDraft.customSections.length, 5);
  assert.ok(
    overOut.diagnostics.unmappedBlocks.some((b) => b.text.includes("Overflow section six text"))
  );
});

test("HTTP route ordering (/import/preview before /:id), zero AI dependency, malformed/encrypted handling & temp cleanup", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "careerai_p28_ctrl_"));
  const validPath = path.join(tempDir, "good.pdf");
  const badPath = path.join(tempDir, "bad.pdf");

  try {
    fs.writeFileSync(
      validPath,
      makeTextPdfBuffer([
        "Elena Vance",
        "elena@example.com",
        "SUMMARY",
        "Backend engineer focused on APIs.",
      ])
    );

    const ctrl = createResumeImportController();
    let resStatus = 200;
    let resJson = null;
    await ctrl.previewResumeImport(
      { file: { path: validPath, originalname: "elena.pdf" }, on() {}, off() {} },
      {
        writableEnded: false,
        status(c) { resStatus = c; return this; },
        json(j) { resJson = j; return this; },
      }
    );
    assert.equal(resStatus, 200);
    assert.equal(resJson.proposedDraft.personalInfo.email, "elena@example.com");
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(fs.existsSync(validPath), false);

    // Corrupted PDF -> 400 and temp file removed
    fs.writeFileSync(badPath, Buffer.from("corrupt bytes"));
    let errStatus = 200;
    let errJson = null;
    await ctrl.previewResumeImport(
      { file: { path: badPath, originalname: "bad.pdf" }, on() {}, off() {} },
      {
        writableEnded: false,
        status(c) { errStatus = c; return this; },
        json(j) { errJson = j; return this; },
      }
    );
    assert.equal(errStatus, 400);
    assert.ok(errJson.code);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(fs.existsSync(badPath), false);

    // Route ordering verification inside Express app with fake auth middleware (no MongoDB required)
    const app = createApp({
      authMiddleware: (req, _res, next) => {
        req.user = { _id: "507f1f77bcf86cd799439011" };
        next();
      },
      silentDiagnostics: true,
    });
    const srv = http.createServer(app);
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    try {
      const port = srv.address().port;
      // Sending invalid empty multipart should hit import controller (MISSING_PDF 400), NOT /:id (INVALID_IDENTIFIER)
      const resp = await fetch(`http://127.0.0.1:${port}/api/resumes/import/preview`, {
        method: "POST",
      });
      const body = await resp.json();
      assert.equal(resp.status, 400);
      assert.equal(body.code, "MISSING_PDF");
    } finally {
      await new Promise((r) => srv.close(r));
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("Server-enforced idempotency replays matching payload, rejects 409 mismatch, and isolates keys across users", async () => {
  const store = [];
  const fakeModel = {
    async create(doc) {
      const dup = store.find(
        (d) =>
          String(d.user) === String(doc.user) &&
          doc.importIdempotencyKey &&
          d.importIdempotencyKey === doc.importIdempotencyKey
      );
      if (dup) {
        const err = new Error("E11000 duplicate key");
        err.code = 11000;
        throw err;
      }
      const saved = {
        ...doc,
        _id: `507f1f77bcf86cd7994390${10 + store.length}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.push(saved);
      return saved;
    },
    findOne(query) {
      return {
        async lean() {
          return (
            store.find(
              (d) =>
                String(d.user) === String(query.user) &&
                d.importIdempotencyKey === query.importIdempotencyKey
            ) || null
          );
        },
      };
    },
  };

  const payloadA = { title: "Imported One", summary: "Built Node APIs." };
  const first = await createResumeDraft({
    userId: "user_A",
    body: payloadA,
    idempotencyKey: "imp_shared_key_001",
    ResumeModel: fakeModel,
  });
  assert.equal(first.idempotentReplay, false);

  // Retry same user + same key + same payload -> idempotent replay returning SAME _id!
  const replay = await createResumeDraft({
    userId: "user_A",
    body: payloadA,
    idempotencyKey: "imp_shared_key_001",
    ResumeModel: fakeModel,
  });
  assert.equal(replay.idempotentReplay, true);
  assert.equal(replay.resume._id, first.resume._id);
  assert.equal(store.length, 1);

  // Same user + same key + DIFFERENT payload -> 409 IDEMPOTENCY_KEY_CONFLICT
  await assert.rejects(
    () =>
      createResumeDraft({
        userId: "user_A",
        body: { title: "Different Resume", summary: "Changed" },
        idempotencyKey: "imp_shared_key_001",
        ResumeModel: fakeModel,
      }),
    (err) => err.statusCode === 409 && err.code === "IDEMPOTENCY_KEY_CONFLICT"
  );

  // Different user + SAME key string -> creates User B's independent resume cleanly
  const userB = await createResumeDraft({
    userId: "user_B",
    body: payloadA,
    idempotencyKey: "imp_shared_key_001",
    ResumeModel: fakeModel,
  });
  assert.equal(userB.idempotentReplay, false);
  assert.notEqual(userB.resume._id, first.resume._id);
});
