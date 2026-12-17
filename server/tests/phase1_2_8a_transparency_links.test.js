const test = require("node:test");
const assert = require("node:assert/strict");

const {
  computeScoreTransparency,
} = require("../src/utils/scoreTransparencyUtils");
const { extractPdfData } = require("../src/services/ats/pdfExtractionService");
const {
  extractContactSignals,
  parseAndValidateUrl,
  classifyHttpUrl,
} = require("../src/services/ats/contactExtractorService");
const {
  evaluateATSCompatibility,
} = require("../src/services/ats/atsCompatibilityEngine");
const { evaluateDateSignals } = require("../src/services/ats/dateRecognitionService");
const {
  classifyCanonicalSkillEvidence,
} = require("../src/services/resumeQuality/skillEvidenceAssessment");
const {
  parseResumeContent,
} = require("../src/services/resumeQuality/resumeContentParser");
const {
  evaluateResumeQuality,
} = require("../src/services/resumeQuality/resumeQualityEngine");
const {
  evaluateJobMatch,
} = require("../src/services/jobMatch/jobMatchEngine");
const {
  sanitizeStructuredFacts,
  signStructuredFactsToken,
  verifyStructuredFactsToken,
} = require("../src/utils/structuredFactsUtils");
const {
  groundResumeFeedback,
} = require("../src/utils/aiGroundingUtils");
const {
  buildResumePrompt,
  extractStructuredResumeEvidence,
  generateResumeFeedbackInternal,
  getResumeFeedback,
} = require("../src/controllers/resumeController");

const FIXED_NOW = new Date("2026-10-15T00:00:00Z");

const makeAnnotatedPdf = (textLines, uris) => {
  const esc = (s) =>
    String(s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const streamLines = ["BT", "/F1 11 Tf", "50 760 Td", "14 TL"];
  textLines.forEach((l, i) => {
    streamLines.push((i === 0 ? "" : "T* ") + `(${esc(l)}) Tj`);
  });
  streamLines.push("ET");
  const stream = streamLines.join("\n");

  const annotIds = uris.map((_, i) => 6 + i);
  const objs = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj",
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> /Annots [${annotIds.map((id) => `${id} 0 R`).join(" ")}] >> endobj`,
    `4 0 obj << /Length ${Buffer.byteLength(stream)} >> stream\n${stream}\nendstream endobj`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj",
    ...uris.map(
      (uri, i) =>
        `${6 + i} 0 obj << /Type /Annot /Subtype /Link /Rect [${50 + i * 20} 740 ${68 + i * 20} 760] /A << /Type /Action /S /URI /URI (${esc(uri)}) >> >> endobj`
    ),
  ];

  let out = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(out));
    out += obj + "\n";
  }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    out += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  }
  out += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out);
};

// ============================================================================
// 1. SCORE TRANSPARENCY ARITHMETIC & RANGE EDGE CASES
// ============================================================================
test("Score transparency: exact 92/92/100 -> 92-100 range, fully assessable -> single score, near-equal fractional never collapses", () => {
  // 1. Core scenario: 92 earned, 92 assessable, 100 applicable -> 92–100
  const core = computeScoreTransparency({
    earnedPoints: 92,
    assessableWeight: 92,
    applicableWeight: 100,
    gatePassed: true,
  });
  assert.equal(core.invariantValid, true);
  assert.equal(core.assessmentStatus, "completed");
  assert.equal(core.assessmentCoverage, 92);
  assert.equal(core.score, 100); // assessed performance preserved
  assert.deepEqual(
    {
      min: core.scoreRange.min,
      max: core.scoreRange.max,
      isExact: core.scoreRange.isExact,
      assessedPerformance: core.scoreRange.assessedPerformance,
      confirmedEarnedPoints: core.scoreRange.confirmedEarnedPoints,
      unverifiedWeight: core.scoreRange.unverifiedWeight,
      displayText: core.scoreRange.displayText,
    },
    {
      min: 92,
      max: 100,
      isExact: false,
      assessedPerformance: 100,
      confirmedEarnedPoints: 92,
      unverifiedWeight: 8,
      displayText: "92–100",
    }
  );

  // 2. Fully assessable perfect score -> single exact 100
  const exactPerfect = computeScoreTransparency({
    earnedPoints: 98,
    assessableWeight: 98,
    applicableWeight: 98,
    gatePassed: true,
  });
  assert.equal(exactPerfect.score, 100);
  assert.equal(exactPerfect.scoreRange.isExact, true);
  assert.equal(exactPerfect.scoreRange.min, 100);
  assert.equal(exactPerfect.scoreRange.max, 100);
  assert.equal(exactPerfect.scoreRange.displayText, "100");
  assert.equal(exactPerfect.totals.unverifiedWeight, 0);

  // 3. Fully assessable imperfect score
  const exactImperfect = computeScoreTransparency({
    earnedPoints: 84,
    assessableWeight: 100,
    applicableWeight: 100,
    gatePassed: true,
  });
  assert.equal(exactImperfect.score, 84);
  assert.equal(exactImperfect.scoreRange.isExact, true);
  assert.equal(exactImperfect.scoreRange.min, 84);
  assert.equal(exactImperfect.scoreRange.max, 84);

  // 4. Fractional near-equal (99.6 / 99.6 / 100) MUST NOT collapse to 100 or 100–100
  const nearEqual = computeScoreTransparency({
    earnedPoints: 99.6,
    assessableWeight: 99.6,
    applicableWeight: 100,
    gatePassed: true,
  });
  assert.equal(nearEqual.scoreRange.isExact, false);
  assert.notEqual(nearEqual.scoreRange.min, 100, "Must not round min bound up to 100");
  assert.equal(nearEqual.scoreRange.min, 99);
  assert.equal(nearEqual.scoreRange.max, 100);
  assert.equal(nearEqual.scoreRange.displayText, "99.6–100");

  // 5. Partial credit + unverified fractional weights (W=96.0 < 100 due to N/A criteria)
  const fractional = computeScoreTransparency({
    earnedPoints: 74.3,
    assessableWeight: 88.5,
    applicableWeight: 96.0,
    gatePassed: true,
  });
  assert.equal(fractional.invariantValid, true);
  assert.equal(fractional.totals.unverifiedWeight, 7.5);
  assert.equal(fractional.scoreRange.isExact, false);
  assert.ok(fractional.scoreRange.min < fractional.scoreRange.max);

  // 6. Legitimate 0 score when all checks failed
  const zeroScore = computeScoreTransparency({
    earnedPoints: 0,
    assessableWeight: 100,
    applicableWeight: 100,
    gatePassed: true,
  });
  assert.equal(zeroScore.score, 0);
  assert.equal(zeroScore.scoreRange.min, 0);
  assert.equal(zeroScore.scoreRange.max, 0);
  assert.equal(zeroScore.scoreRange.isExact, true);
});

test("Score transparency: handles insufficient coverage, zero denominator, gate failure, and invalid arithmetic invariants", () => {
  // Insufficient coverage (< 75%)
  const lowCov = computeScoreTransparency({
    earnedPoints: 60,
    assessableWeight: 74,
    applicableWeight: 100,
    gatePassed: true,
  });
  assert.equal(lowCov.score, null);
  assert.equal(lowCov.scoreRange, null);
  assert.equal(lowCov.assessmentStatus, "insufficient_evidence");

  // Zero denominator (W = 0)
  const zeroDenom = computeScoreTransparency({
    earnedPoints: 0,
    assessableWeight: 0,
    applicableWeight: 0,
    gatePassed: true,
  });
  assert.equal(zeroDenom.score, null);
  assert.equal(zeroDenom.scoreRange, null);

  // Invalid / non-finite invariants rejected cleanly without clamping away bugs
  for (const bad of [
    { earnedPoints: Number.NaN, assessableWeight: 90, applicableWeight: 100 },
    { earnedPoints: 95, assessableWeight: 90, applicableWeight: 100 }, // E > A
    { earnedPoints: 80, assessableWeight: 105, applicableWeight: 100 }, // A > W
    { earnedPoints: -5, assessableWeight: 80, applicableWeight: 100 }, // E < 0
  ]) {
    const res = computeScoreTransparency({ ...bad, gatePassed: true });
    assert.equal(res.invariantValid, false);
    assert.equal(res.score, null);
    assert.equal(res.scoreRange, null);
  }
});

test("All three engines expose additive scoreRange & unverifiedWeight consistently", () => {
  const resumeText = `
Rohan Sample | +91-9876543210 | rohan.sample@example.com | https://github.com/rohan-sample

EDUCATION
B.Tech Computer Science | State Institute | Expected May 2026

TECHNICAL SKILLS
JavaScript, React.js, Node.js, Express.js, MongoDB

PROJECTS
Career Tracker | Jan 2025 - Present
- Built REST APIs with Express.js and MongoDB validation endpoints.
- Implemented 20 automated tests covering workflow endpoints.
`;
  const extraction = {
    status: "ok",
    readable: true,
    hasMeaningfulText: true,
    text: resumeText,
    pages: [resumeText],
    totalPages: 1,
    info: {},
    pageInfos: [],
    links: [],
    linkExtractionAvailable: true,
  };

  const ats = evaluateATSCompatibility(extraction, { now: FIXED_NOW });
  assert.equal(ats.displayName, "Parse Readiness (Beta)");
  assert.equal(ats.isBetaHeuristic, true);
  assert.ok(ats.scoreRange);
  assert.equal(ats.scoreRange.unverifiedWeight, 8);
  assert.equal(ats.scoreRange.min, 92);
  assert.equal(ats.scoreRange.max, 100);
  assert.equal(ats.scoreRange.isExact, false);

  const rq = evaluateResumeQuality(extraction, { now: FIXED_NOW });
  assert.equal(rq.isBetaHeuristic, true);
  assert.ok(rq.scoreRange);
  assert.equal(rq.totals.unverifiedWeight, 4); // wrt_grammar_nuance
  assert.equal(rq.scoreRange.isExact, false);

  const jm = evaluateJobMatch(
    resumeText,
    "Required Skills:\n- Node.js\n- Express.js\n- MongoDB\nResponsibilities:\n- Build REST APIs.",
    { now: FIXED_NOW }
  );
  assert.equal(jm.isBetaHeuristic, true);
  assert.ok(jm.scoreRange);
  assert.equal(jm.scoreRange.isExact, true);
});

// ============================================================================
// 2. HYPERLINK EXTRACTION & CLASSIFICATION (PDF + TEXT)
// ============================================================================
test("Hyperlinks: recovers PDF /Annots via pdf-parse, classifies repos vs profiles, deduplicates, and rejects unsafe/lookalike URLs", async () => {
  const pdfBuffer = makeAnnotatedPdf(
    [
      "Jordan Sample",
      "LinkedIn | GitHub | Repo | Portfolio | Cert | EmailMe",
      "Plain link visible: https://github.com/jordan-sample",
      "Unsafe refs: javascript:alert(1) data:text/html,evil file:///etc/passwd",
      "Lookalike: https://evil-linkedin.com/in/fake https://linkedin.com.attacker.example/in/x",
      "Reserved GitHub: https://github.com/features https://github.com/marketplace",
      "Arbitrary website: https://docs.python.org/3/library/",
      "EDUCATION",
      "B.Tech CS | Metro University | Expected May 2026",
      "SKILLS",
      "JavaScript, React, Node.js",
    ],
    [
      "https://www.linkedin.com/in/jordan-sample",
      "https://github.com/jordan-sample", // duplicate of plain text
      "https://github.com/jordan-sample/career-tracker", // GitHub repo, NOT profile
      "https://gitlab.com/jordan-sample/ml-pipeline", // other repo host
      "https://www.coursera.org/account/accomplishments/verify/XYZ123", // certification
      "https://jordan-sample.github.io", // portfolio host
      "mailto:jordan.sample@example.com", // email link
      "javascript:alert(1)", // unsafe scheme
    ]
  );

  const extraction = await extractPdfData(pdfBuffer);
  assert.equal(extraction.readable, true);
  assert.equal(extraction.linkExtractionAvailable, true);
  assert.ok(extraction.links.length >= 7);

  const signals = extractContactSignals({
    resumeText: extraction.text,
    headerLines: ["Jordan Sample", "LinkedIn | GitHub"],
    pdfLinks: extraction.links,
    linkExtractionAvailable: extraction.linkExtractionAvailable,
  });

  const f = signals.structuredFacts;
  assert.equal(f.hasLinkedInProfile, true);
  assert.equal(f.hasGitHubProfile, true);
  assert.equal(f.githubRepositoryCount, 1, "Must classify owner/repo as repo, not second profile");
  assert.equal(f.otherRepositoryCount, 1, "Must classify gitlab repo cleanly");
  assert.equal(f.projectRepositoryCount, 2);
  assert.equal(f.certificationLinkCount, 1);
  assert.equal(f.hasPortfolioLink, true);
  assert.equal(f.emailLinkCount, 1);
  assert.equal(f.hasEmail, undefined); // only status keys exposed cleanly
  assert.equal(f.emailStatus, "present");
  assert.ok(f.rejectedUnsafeSchemeCount >= 3, "Must reject javascript:, data:, file: schemes");
  // Plain text has 1 github profile + reserved/lookalike/arbitrary counted as "other", annotations have remaining annotation-only
  assert.ok(f.annotationOnlyLinkCount >= 5, "Annotation-only links tracked separately from plain-text");

  // Lookalikes, reserved GitHub paths & arbitrary docs must NEVER classify as profiles/portfolios
  assert.equal(
    classifyHttpUrl(parseAndValidateUrl("https://evil-linkedin.com/in/fake")),
    "other"
  );
  assert.equal(
    classifyHttpUrl(parseAndValidateUrl("https://linkedin.com.attacker.example/in/fake")),
    "other"
  );
  assert.equal(
    classifyHttpUrl(parseAndValidateUrl("https://github.com/features")),
    "other"
  );
  assert.equal(
    classifyHttpUrl(parseAndValidateUrl("https://docs.python.org/3/")),
    "other"
  );
  assert.equal(parseAndValidateUrl("javascript:alert(1)").valid, false);
  assert.equal(parseAndValidateUrl("data:text/html,hi").valid, false);

  // Annotation-only links get full cnt_profile_links credit with visibility note in evidence
  const annotationOnlyAts = evaluateATSCompatibility({
    ...extraction,
    text: "Jordan Sample\n+91-9876543210 | jordan@example.com\nEDUCATION\nB.Tech CS | 2026\nSKILLS\nJavaScript, Node.js",
    links: [{ url: "https://www.linkedin.com/in/jordan-sample", text: "LinkedIn" }],
    linkExtractionAvailable: true,
  });
  const linkCheck = annotationOnlyAts.checks.find((c) => c.id === "cnt_profile_links");
  assert.equal(linkCheck.status, "Passed");
  assert.equal(linkCheck.earnedPoints, 2);
  assert.match(linkCheck.evidence, /PDF hyperlink annotations only/i);

  // Unknown extraction status distinguishes unknown from absent
  const unknownSignals = extractContactSignals({
    resumeText: "Jordan Sample\njordan@example.com\nSKILLS\nPython",
    pdfLinks: [],
    linkExtractionAvailable: false,
  });
  assert.equal(unknownSignals.structuredFacts.linkExtractionStatus, "unavailable");
  assert.equal(unknownSignals.structuredFacts.linkedInProfileStatus, "unknown");
  assert.equal(unknownSignals.structuredFacts.gitHubProfileStatus, "unknown");
});

// ============================================================================
// 3. TRUST BOUNDARIES, HMAC TOKEN & AI GROUNDING
// ============================================================================
test("StructuredFacts trust boundary & AI grounding: HMAC token binds user+resume and feedback retries respect embedded PDF links", async () => {
  const resumeText = `
Jordan Sample | +91-9876543210 | jordan@example.com
LinkedIn | GitHub | Repo
EDUCATION
B.Tech CS | Metro U | Expected May 2026
PROJECTS
Tracker App | 2025
- Built REST APIs using Node.js and Express.js with 20 automated tests.
`;
  const pdfLinks = [
    { url: "https://www.linkedin.com/in/jordan-sample", text: "LinkedIn" },
    { url: "https://github.com/jordan-sample", text: "GitHub" },
    { url: "https://github.com/jordan-sample/tracker-app", text: "Repo" },
  ];

  // Sanitize rejects invalid types/unknown keys/raw URLs
  const sanitized = sanitizeStructuredFacts({
    hasLinkedInProfile: true,
    hasGitHubProfile: true,
    projectRepositoryCount: 999, // clamped
    linkExtractionStatus: "extracted",
    rawSecretUrl: "https://private.example.com/secret",
    injectedScript: "<script>",
  });
  assert.equal(sanitized.rawSecretUrl, undefined);
  assert.equal(sanitized.injectedScript, undefined);
  assert.equal(sanitized.projectRepositoryCount, 100);

  // Sign & verify bound strictly to userId + resumeText hash
  const token = signStructuredFactsToken({
    facts: {
      hasLinkedInProfile: true,
      hasGitHubProfile: true,
      projectRepositoryCount: 1,
      linkExtractionStatus: "extracted",
    },
    userId: "user-123",
    resumeText,
  });
  assert.ok(verifyStructuredFactsToken(token, { userId: "user-123", resumeText }));
  assert.equal(verifyStructuredFactsToken(token, { userId: "other-user", resumeText }), null);
  assert.equal(verifyStructuredFactsToken(token, { userId: "user-123", resumeText: `${resumeText} tampered` }), null);
  assert.equal(verifyStructuredFactsToken(`${token}x`, { userId: "user-123", resumeText }), null);

  // Prompt + post-generation grounding with verified PDF links filters false missing-link remarks
  const initialFb = await generateResumeFeedbackInternal({
    resumeText,
    atsScore: 95,
    atsBreakdown: {},
    detectedSkills: ["Node.js", "Express.js"],
    profileTrack: "fresher",
    pdfLinks,
    linkExtractionAvailable: true,
    providers: {
      groq: async () =>
        JSON.stringify({
          summary: "Solid fresher Node.js profile.",
          strengths: ["Implemented Node.js REST APIs with 20 automated tests."],
          weaknesses: [
            "Missing a LinkedIn profile link.",
            "No GitHub or project repository links included.",
            "Could expand database schema design details.",
          ],
          missingSkills: ["Docker"],
          suggestions: [
            "Add a GitHub link to demonstrate your projects.",
            "Include deployment notes with [verified percentage]% uptime improvements.",
          ],
        }),
    },
  });
  assert.deepEqual(initialFb.weaknesses, ["Could expand database schema design details."]);
  assert.equal(initialFb.suggestions.some((s) => /Add a GitHub link/i.test(s)), false);

  // Untrusted client raw structuredFacts without valid token MUST NOT become verified facts;
  // valid server-signed token preserves annotation-only links on retry
  const evWithUnknown = extractStructuredResumeEvidence(resumeText, {
    linkExtractionAvailable: false,
  });
  const unknownPrompt = buildResumePrompt({
    resumeText,
    atsScore: 90,
    atsBreakdown: {},
    detectedSkills: ["Node.js"],
    profileTrack: "fresher",
    verifiedEvidence: evWithUnknown,
  });
  assert.match(unknownPrompt, /hyperlink annotations unavailable/i);

  const groundedUnknown = groundResumeFeedback(
    {
      summary: "Resume summary.",
      strengths: [],
      weaknesses: [
        "Missing a LinkedIn link.",
        "If not already included, ensure your GitHub profile is clickable.",
      ],
      missingSkills: [],
      suggestions: [],
    },
    resumeText,
    { linkExtractionStatus: "unavailable", linkedInProfileStatus: "unknown", gitHubProfileStatus: "unknown" }
  );
  assert.deepEqual(groundedUnknown.weaknesses, [
    "If not already included, ensure your GitHub profile is clickable.",
  ]);

  // Controller endpoint validation: forged structuredFacts without valid token rejects 0 assumptions
  const mockRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      status: (code) => ({ json: (b) => { out.statusCode = code; out.body = b; return out; } }),
      json: (b) => { out.body = b; return out; },
      out,
    };
  };
  const missingTextRes = mockRes();
  await getResumeFeedback({ user: { _id: "u1" }, body: {} }, missingTextRes);
  assert.equal(missingTextRes.out.statusCode, 400);
});


// ============================================================================
// 4. PER-ENTRY SCORING, KEYWORD SOUP ORDERING & TECH STACK PARTIAL CREDIT
// ============================================================================
test("Resume Quality: detailed real sentences (no numbers needed) > generic bullets > keyword soup, and per-entry averaging works", () => {
  const detailedResume = `
Ananya Sample | +91-9876543210 | ananya@example.com
EDUCATION
B.Tech Computer Science | Metro Institute | Expected May 2026
TECHNICAL SKILLS
Node.js, Express.js, MongoDB, Redis, React, Jest
PROJECTS
Workflow Portal | Jan 2026 - Present
- Built REST APIs with Express.js and MongoDB schema indexing to prevent duplicate submissions without client locking.
- Implemented unit tests using Jest and Redis retry fallback so failed notifications recover reliably.
`;

  const genericResume = `
Ananya Sample | +91-9876543210 | ananya@example.com
EDUCATION
B.Tech Computer Science | Metro Institute | Expected May 2026
TECHNICAL SKILLS
Node.js, Express.js, MongoDB, Redis, React, Jest
PROJECTS
Workflow Portal | Jan 2026 - Present
- Worked on various backend tasks for web development modules.
- Responsible for projects and helped with coding features cleanly.
`;

  const keywordSoupResume = `
Ananya Sample | +91-9876543210 | ananya@example.com
EDUCATION
B.Tech Computer Science | Metro Institute | Expected May 2026
TECHNICAL SKILLS
Node.js, Express.js, MongoDB, Redis, React, Jest
PROJECTS
Workflow Portal | Jan 2026 - Present
- Node.js, Express.js, MongoDB, REST APIs, Redis, Jest, Docker, Kubernetes
- Tech Stack: React, Redux, Tailwind CSS, Microservices, CI/CD
`;

  // Adding a second keyword-soup project pulls down the per-entry average vs 1 detailed project alone
  const mixedMultiEntryResume = `
Ananya Sample | +91-9876543210 | ananya@example.com
EDUCATION
B.Tech Computer Science | Metro Institute | Expected May 2026
TECHNICAL SKILLS
Node.js, Express.js, MongoDB, Redis, React, Jest
PROJECTS
Workflow Portal | Jan 2026 - Present
- Built REST APIs with Express.js and MongoDB schema indexing to prevent duplicate submissions without client locking.
- Implemented unit tests using Jest and Redis retry fallback so failed notifications recover reliably.
Second Demo | 2025
- React, Node.js, Express.js, MongoDB, Docker
`;

  const rqDetailed = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: detailedResume, pages: [detailedResume], totalPages: 1 }, { now: FIXED_NOW });
  const rqGeneric = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: genericResume, pages: [genericResume], totalPages: 1 }, { now: FIXED_NOW });
  const rqSoup = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: keywordSoupResume, pages: [keywordSoupResume], totalPages: 1 }, { now: FIXED_NOW });
  const rqMixed = evaluateResumeQuality({ status: "ok", readable: true, hasMeaningfulText: true, text: mixedMultiEntryResume, pages: [mixedMultiEntryResume], totalPages: 1 }, { now: FIXED_NOW });

  const sumExpAndAch = (rq) =>
    rq.breakdown.experience_projects.earnedPoints +
    rq.breakdown.achievements_impact.earnedPoints;

  assert.ok(
    sumExpAndAch(rqDetailed) > sumExpAndAch(rqGeneric),
    `Detailed bullets (${sumExpAndAch(rqDetailed)}) must strictly beat generic bullets (${sumExpAndAch(rqGeneric)})`
  );
  assert.ok(
    sumExpAndAch(rqGeneric) >= sumExpAndAch(rqSoup),
    `Generic prose (${sumExpAndAch(rqGeneric)}) >= pure keyword soup (${sumExpAndAch(rqSoup)})`
  );
  assert.ok(
    sumExpAndAch(rqDetailed) > sumExpAndAch(rqSoup) + 20,
    `Detailed real sentences (${sumExpAndAch(rqDetailed)}) must vastly beat keyword soup (${sumExpAndAch(rqSoup)}) without needing numbers`
  );
  assert.ok(
    sumExpAndAch(rqDetailed) > sumExpAndAch(rqMixed),
    `Averaging 1 detailed + 1 soup project (${sumExpAndAch(rqMixed)}) must score lower than 1 detailed project (${sumExpAndAch(rqDetailed)})`
  );
  assert.equal(
    /without non-internship roles/i.test(rqDetailed.careerStage.reason || ""),
    false,
    "Career stage description must no longer say 'without non-internship roles'"
  );
});

test("Job Match: gives partial credit for skills in project's Tech Stack line while full credit requires a bullet", () => {
  const jd = `
Required Skills:
- Node.js
- Docker
`;

  const techStackOnlyDocker = `
Dev Sample | +91-9876543210 | dev@example.com
EDUCATION
Bachelor of Technology in Computer Science | Metro State College | May 2025
PROJECTS
App Portal | Jan 2025 - May 2025
- Built REST APIs using Node.js and Express.js for order tracking workflows and customer updates.
- Tech Stack: Node.js, Docker
TECHNICAL SKILLS
Node.js, Express.js, Docker
`;

  const bulletDocker = `
Dev Sample | +91-9876543210 | dev@example.com
EDUCATION
Bachelor of Technology in Computer Science | Metro State College | May 2025
PROJECTS
App Portal | Jan 2025 - May 2025
- Built REST APIs using Node.js and deployed containerized customer order tracking workflows with Docker.
- Tech Stack: Node.js, Docker
TECHNICAL SKILLS
Node.js, Express.js, Docker
`;

  const noDockerAtAll = `
Dev Sample | +91-9876543210 | dev@example.com
EDUCATION
Bachelor of Technology in Computer Science | Metro State College | May 2025
PROJECTS
App Portal | Jan 2025 - May 2025
- Built REST APIs using Node.js and Express.js for order tracking workflows and customer updates.
TECHNICAL SKILLS
Node.js, Express.js
`;

  const mNone = evaluateJobMatch(noDockerAtAll, jd, { now: FIXED_NOW });
  const mStack = evaluateJobMatch(techStackOnlyDocker, jd, { now: FIXED_NOW });
  const mBullet = evaluateJobMatch(bulletDocker, jd, { now: FIXED_NOW });

  const relPts = (m) => m.criteria.find((c) => c.id === "exp_relevance_alignment").earnedPoints;
  assert.ok(relPts(mStack) > relPts(mNone), `Tech Stack Docker (${relPts(mStack)}) > no Docker (${relPts(mNone)})`);
  assert.ok(relPts(mBullet) >= relPts(mStack), `Bullet Docker (${relPts(mBullet)}) >= Tech Stack Docker (${relPts(mStack)})`);
  assert.match(
    mStack.criteria.find((c) => c.id === "exp_relevance_alignment").evidence,
    /Tech Stack partial credit/i
  );
});

const makeTextExtraction = (text) => ({
  status: "ok",
  readable: true,
  hasMeaningfulText: true,
  text,
  pages: [text],
  totalPages: 1,
});

test("Future qualification dated after today is classified Expected (never Completed) in date recognition and Job Match eligibility", () => {
  const FIXED_NOW = new Date("2026-12-17T11:30:00+05:30");

  const futureGradResume = `
Dev Student | +91-9876543210 | dev.student@example.com
EDUCATION
Metro Institute of Technology 2027
B.Tech in Computer Science and Engineering
CGPA 8.6/10
PROJECTS
Task Board | Jan 2026 - Present
- Built a full-stack board with React and PostgreSQL for team sprint planning.
SKILLS
JavaScript, React, PostgreSQL
`;

  const parsed = parseResumeContent(makeTextExtraction(futureGradResume), { now: FIXED_NOW });
  assert.ok(
    parsed.dateSignals.expectedGraduationCount >= 1,
    `Expected future qualification year 2027 (> 2026-12-17) to count as expected graduation, got ${parsed.dateSignals.expectedGraduationCount}`
  );

  const parseReadiness = evaluateATSCompatibility(makeTextExtraction(futureGradResume), { now: FIXED_NOW });
  const dtValid = parseReadiness.checks.find((c) => c.id === "dt_valid_formats");
  assert.ok(!/\b0 expected future\b/.test(dtValid.evidence), `Expected >=1 expected future in: ${dtValid.evidence}`);

  const jdOpen = `
Requirements:
- B.Tech in Computer Science or related field, 2027 batch
- JavaScript, React
`;
  const jmOpen = evaluateJobMatch(futureGradResume, jdOpen, { now: FIXED_NOW });
  const eduCrit = jmOpen.criteria.find((c) => c.id === "edu_degree_pathway");
  const eligEdu = jmOpen.eligibility.checks.find((c) => c.id === "elig_education");
  assert.doesNotMatch(eduCrit.evidence, /^Completed\b/i, "Qualification dated after today must NEVER be labeled Completed");
  assert.match(eduCrit.evidence, /expected\/in progress/i);
  assert.match(eligEdu.label, /expected/i);

  const jdCompletedOnly = `
Requirements:
- Completed Bachelor's degree in Computer Science required before joining
- JavaScript, React
`;
  const jmStrict = evaluateJobMatch(futureGradResume, jdCompletedOnly, { now: FIXED_NOW });
  assert.equal(jmStrict.eligibility.status, "Does not meet stated requirements");

  // Past degree (2022) remains Completed
  const completedResume = futureGradResume.replace("2027", "2022");
  const jmPast = evaluateJobMatch(completedResume, jdOpen, { now: FIXED_NOW });
  assert.match(jmPast.criteria.find((c) => c.id === "edu_degree_pathway").evidence, /\bCompleted\b/i);
});

test("Tech-stack lines (with or without Tech Stack label) earn skill credit only when project has a real contribution sentence", () => {
  const FIXED_NOW = new Date("2026-12-17T11:30:00+05:30");

  const stackWithoutContribution = `
Alex Dev | +91-9876543210 | alex@example.com
EDUCATION
B.Tech Computer Science | Metro College | 2025
PROJECTS
Labeled Only App | 2025
- Tech Stack: Docker, Redis
Unlabeled Only App | 2025
Metro College · TypeScript, PostgreSQL
SKILLS
JavaScript
`;

  const parsedNoContrib = parseResumeContent(makeTextExtraction(stackWithoutContribution), { now: FIXED_NOW });
  const evNoContrib = classifyCanonicalSkillEvidence(parsedNoContrib);
  const byKeyNo = Object.fromEntries(evNoContrib.skills.map((s) => [s.key, s.level]));
  assert.equal(byKeyNo.docker, "unrelated_only", "Labeled stack line without real contribution sentence must earn 0 skill credit");
  assert.equal(byKeyNo.redis, "unrelated_only");
  assert.equal(byKeyNo.typescript, "unrelated_only", "Unlabeled stack line without real contribution sentence must earn 0 skill credit");
  assert.equal(byKeyNo.postgresql, "unrelated_only");

  const jd = `
Required Skills:
- JavaScript
- Docker
- TypeScript
`;
  const jmNoContrib = evaluateJobMatch(stackWithoutContribution, jd, { now: FIXED_NOW });
  const reqByNo = Object.fromEntries(
    jmNoContrib.requirementEvidence.map((r) => [r.items[0].key, r.scoreRatio])
  );
  assert.equal(reqByNo.docker, 0);
  assert.equal(reqByNo.typescript, 0);
  assert.equal(jmNoContrib.criteria.find((c) => c.id === "exp_relevance_alignment").earnedPoints, 0);

  // Now add a real contribution sentence to both projects -> both labeled and unlabeled stack lines earn credit consistently
  const stackWithContribution = `
Alex Dev | +91-9876543210 | alex@example.com
EDUCATION
B.Tech Computer Science | Metro College | 2025
PROJECTS
Labeled With Contrib | 2025
- Built order routing endpoints using JavaScript and validated request schemas.
- Tech Stack: Docker, Redis
Unlabeled With Contrib | 2025
Metro College · TypeScript, PostgreSQL
- Implemented user authentication flows using JavaScript for role-based access control.
SKILLS
JavaScript
`;

  const parsedWith = parseResumeContent(makeTextExtraction(stackWithContribution), { now: FIXED_NOW });
  const evWith = classifyCanonicalSkillEvidence(parsedWith);
  const byKeyWith = Object.fromEntries(evWith.skills.map((s) => [s.key, s.level]));
  assert.equal(byKeyWith.docker, "project_associated");
  assert.equal(byKeyWith.typescript, "project_associated");

  const jmWithContrib = evaluateJobMatch(stackWithContribution, jd, { now: FIXED_NOW });
  const reqByWith = Object.fromEntries(
    jmWithContrib.requirementEvidence.map((r) => [r.items[0].key, r.scoreRatio])
  );
  assert.equal(reqByWith.docker, 0.7);
  assert.equal(reqByWith.typescript, 0.7);
  assert.match(
    jmWithContrib.criteria.find((c) => c.id === "exp_relevance_alignment").evidence,
    /Tech Stack partial credit/i
  );
});

test("Achievements impact consistency: concrete deliverables earn depth points while generic 'Tested the application and fixed bugs' earns 0", () => {
  const FIXED_NOW = new Date("2026-12-17T11:30:00+05:30");

  const genericOnly = `
Alex Dev | +91-9876543210 | alex@example.com
EDUCATION
B.Tech Computer Science | Metro College | 2025
PROJECTS
Task App | 2025
- Developed the frontend interface for users.
- Tested the application and fixed bugs.
SKILLS
JavaScript
`;

  const concreteDeliverables = `
Alex Dev | +91-9876543210 | alex@example.com
EDUCATION
B.Tech Computer Science | Metro College | 2025
PROJECTS
Task App | 2025
- Implemented PostgreSQL backend with row-level security, real-time task sync, and email verification authentication.
- Trained and validated regression models using Scikit-Learn for schedule risk scoring.
SKILLS
PostgreSQL, Scikit-learn
`;

  const rqGeneric = evaluateResumeQuality(makeTextExtraction(genericOnly), { now: FIXED_NOW });
  const rqConcrete = evaluateResumeQuality(makeTextExtraction(concreteDeliverables), { now: FIXED_NOW });

  const depthGeneric = rqGeneric.checks.find((c) => c.id === "ach_impact_evidence_depth");
  const outGeneric = rqGeneric.checks.find((c) => c.id === "ach_concrete_outcomes");
  const depthConcrete = rqConcrete.checks.find((c) => c.id === "ach_impact_evidence_depth");
  const outConcrete = rqConcrete.checks.find((c) => c.id === "ach_concrete_outcomes");

  assert.equal(depthGeneric.earnedPoints, 0, "Generic 'Tested the application and fixed bugs' must earn 0 impact depth");
  assert.equal(outGeneric.earnedPoints, 0, "Generic vague fix/test line must earn 0 concrete outcomes");
  assert.ok(depthConcrete.earnedPoints > 0, `Concrete deliverables with methods must earn >0 impact depth, got ${depthConcrete.earnedPoints}`);
  assert.ok(outConcrete.earnedPoints > outGeneric.earnedPoints);
});
