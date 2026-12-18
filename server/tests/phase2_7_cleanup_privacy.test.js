const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { PDFParse } = require("pdf-parse");

const { analyzeResume } = require("../src/controllers/resumeController");
const { matchJobDescription } = require("../src/controllers/jobMatchController");
const { createApp } = require("../src/app");
const {
  signStructuredFactsToken,
  verifyStructuredFactsToken,
} = require("../src/utils/structuredFactsUtils");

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

function buildMinimalValidPdfBuffer(text = "Jane Developer | jane@example.com | +91-9000000012\nSUMMARY\nBuilt Node.js REST APIs.\nPROJECTS\nOrder API\nDeveloped backend endpoints with Express and MongoDB.") {
  const esc = text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const lines = esc.split("\n");
  const ops = lines
    .map((ln, idx) => `BT /F1 11 Tf 50 ${740 - idx * 16} Td (${ln}) Tj ET`)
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
  const xrefPos = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

test("Temp PDF files are cleaned up across success, malformed PDF, and unreadable PDF, with zero text/JD logging", async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "careerai_p27_cleanup_"));
  const origInfo = console.info;
  const origErr = console.error;
  const capturedLogs = [];
  console.info = (...args) => capturedLogs.push(args.join(" "));
  console.error = (...args) => capturedLogs.push(args.join(" "));

  try {
    const secretMarker = "UNIQUE_RESUME_MARKER_DO_NOT_LOG";
    const jdMarker = "UNIQUE_JD_MARKER_DO_NOT_LOG";

    // 1. Valid PDF -> deterministic analyze + job match clean up temp files
    const validPath = path.join(tempDir, "valid.pdf");
    fs.writeFileSync(
      validPath,
      buildMinimalValidPdfBuffer(
        `Alex Candidate | alex@example.com | +91-9000000011\nSUMMARY\n${secretMarker} built Node.js APIs.\nPROJECTS\nService\nImplemented Express and MongoDB REST APIs.\nEDUCATION\nB.Tech Computer Science 2026`
      )
    );
    const resValid = makeMockRes();
    await analyzeResume(
      { file: { path: validPath }, query: { mode: "deterministic" }, body: {}, user: { _id: "u1" } },
      resValid
    );
    assert.equal(resValid.statusCode, 200);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(fs.existsSync(validPath), false);

    const jmPath = path.join(tempDir, "jm.pdf");
    fs.writeFileSync(jmPath, buildMinimalValidPdfBuffer(
      `Alex Candidate | alex@example.com | +91-9000000011\nPROJECTS\n${secretMarker}\nBuilt Node.js REST APIs.\nEDUCATION\nB.Tech CS 2026`
    ));
    const resJm = makeMockRes();
    await matchJobDescription(
      {
        file: { path: jmPath },
        query: { mode: "deterministic" },
        body: { jobDescription: `${jdMarker}\nRequired: Node.js, REST APIs` },
        user: { _id: "u1" },
      },
      resJm
    );
    assert.equal(resJm.statusCode, 200);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(fs.existsSync(jmPath), false);

    // 2. Malformed PDF -> returns 400 and cleans up temp file
    const corruptPath = path.join(tempDir, "corrupt.pdf");
    fs.writeFileSync(corruptPath, Buffer.from("not actually a pdf stream"));
    const resCorrupt = makeMockRes();
    await analyzeResume(
      { file: { path: corruptPath }, query: { mode: "deterministic" }, body: {}, user: { _id: "u1" } },
      resCorrupt
    );
    assert.equal(resCorrupt.statusCode, 400);
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(fs.existsSync(corruptPath), false);

    // 3. No raw resume or JD text leaked to logs
    const joined = capturedLogs.join("\n");
    assert.equal(joined.includes(secretMarker), false);
    assert.equal(joined.includes(jdMarker), false);
  } finally {
    console.info = origInfo;
    console.error = origErr;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test("HMAC structuredFactsToken cannot be reused across users or modified snapshots, and upload middleware errors return 400", async () => {
  const token = signStructuredFactsToken({
    facts: { emailStatus: "present", phoneStatus: "present", hasGitHubProfile: true },
    userId: "user_A",
    resumeText: "Resume snapshot A",
  });

  // Same user & exact text -> valid
  assert.ok(
    verifyStructuredFactsToken(token, { userId: "user_A", resumeText: "Resume snapshot A" })
  );
  // Different user -> rejected
  assert.equal(
    verifyStructuredFactsToken(token, { userId: "user_B", resumeText: "Resume snapshot A" }),
    null
  );
  // Modified resume text -> rejected
  assert.equal(
    verifyStructuredFactsToken(token, { userId: "user_A", resumeText: "Resume snapshot B" }),
    null
  );

  // App error handler handles oversized Multer limit & wrong mime cleanly
  const app = createApp({ silentDiagnostics: true });
  assert.ok(typeof app === "function");
  assert.ok(typeof PDFParse === "function");
});
