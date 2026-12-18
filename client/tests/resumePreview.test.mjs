import test from "node:test";
import assert from "node:assert/strict";
import {
  PAGE_SPECS,
  buildResumePreviewModel,
  calculateEstimatedPageCount,
  sanitizePreviewLink,
} from "../src/lib/resumePreviewModel.js";
import {
  createInitialEditorState,
  normalizeResumeDocument,
  resumeEditorReducer,
} from "../src/lib/resumeEditorState.js";

function deepFreeze(obj) {
  if (obj && typeof obj === "object") {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
  }
  return obj;
}

test("Preview model handles empty & partially incomplete drafts without mutating input or crashing", () => {
  const emptyDraft = deepFreeze(normalizeResumeDocument({}));
  const emptyModel = buildResumePreviewModel(emptyDraft);
  assert.equal(emptyModel.isEmptyDraft, true);
  assert.equal(emptyModel.header.hasContent, false);
  assert.equal(emptyModel.sections.length, 0);

  // Incomplete draft: empty candidate name, missing institution/org/project headings,
  // blank bullets, empty skill category name with populated skills, invalid email/partial URL
  const partialDraft = deepFreeze(
    normalizeResumeDocument({
      personalInfo: {
        fullName: "",
        email: "not-an-email-yet",
        portfolio: "github.com/incomplete",
        github: "https://user:secret@github.com/u",
        linkedin: "javascript:alert(1)",
      },
      education: [
        { id: "edu_1", institution: "", degree: "B.Tech", currentlyStudying: true },
      ],
      technicalSkills: [
        { id: "skl_1", category: "", items: ["Node.js", "   "] },
        { id: "skl_empty", category: "", items: [] },
      ],
      experience: [
        { id: "exp_1", organization: "", role: "", bullets: ["", "Shipped API"] },
      ],
      projects: [
        { id: "prj_1", projectName: "", technologies: ["C++"], bullets: [""] },
      ],
      certifications: [
        { id: "crt_1", certificationName: "", issuer: "Coursera", issueDate: "2026-01" },
      ],
    })
  );

  const model = buildResumePreviewModel(partialDraft);
  assert.equal(model.isEmptyDraft, false);
  // Incomplete email renders cleanly as plain text; unsafe schemes & credentialed URLs produce zero href
  assert.equal(model.header.contactItems[0].text, "not-an-email-yet");
  assert.equal(model.header.contactItems[1].text, "github.com/incomplete");
  assert.equal(model.header.contactItems[1].isClickable, false);
  assert.equal(
    model.header.contactItems.some((c) => c.href && c.href.includes("javascript:")),
    false
  );
  assert.equal(
    model.header.contactItems.some((c) => c.href && c.href.includes("secret")),
    false
  );

  // Populated entries with missing primary headings MUST still render
  assert.equal(model.sections.length, 5);
  assert.equal(model.sections[0].entries[0].primaryHeading, "B.Tech");
  assert.equal(model.sections[0].entries[0].dateText, "Present");
  assert.deepEqual(model.sections[1].groups, [
    { id: "skl_1", category: "", skills: ["Node.js"] },
  ]);
  assert.deepEqual(model.sections[2].entries[0].bullets, ["Shipped API"]);
  assert.equal(model.sections[3].entries[0].primaryHeading, "Project");
  assert.equal(model.sections[4].entries[0].primaryHeading, "Coursera");
});

test("Preview model renders all 10 section types, respects order, hiddenSections, customTitles, technical text & URL safety", () => {
  const draft = normalizeResumeDocument({
    personalInfo: {
      fullName: "Jordan Alex",
      professionalTitle: "Systems Engineer",
      email: "jordan@example.com",
      phone: "+91-9000000000",
      location: "Bengaluru",
      linkedin: "https://linkedin.com/in/jordanalex",
      github: "https://github.com/jordanalex",
      additionalLinks: [{ id: "lnk_1", label: "Site", url: "https://jordanalex.dev" }],
    },
    summary: "Built C++ / C# & Node.js Array<T> engine where p99 <= 5ms && Δ ≈ 0.1% 🚀.",
    education: [
      {
        id: "edu_1",
        institution: "Tech Institute",
        degree: "B.Tech",
        fieldOfStudy: "Computer Science",
        startDate: "2023-08",
        endDate: "Expected May 2027",
        currentlyStudying: true,
        academicScore: "9.1 CGPA",
      },
    ],
    technicalSkills: [{ id: "skl_1", category: "Core", items: ["C++", "Node.js"] }],
    experience: [
      {
        id: "exp_1",
        organization: "CloudTech",
        role: "SWE Intern",
        employmentType: "Internship",
        location: "Remote",
        startDate: "2025-05",
        currentlyWorking: true,
        bullets: ["Handled x <= y && O(n log n) pipeline."],
      },
    ],
    projects: [
      {
        id: "prj_1",
        projectName: "QueryFlow",
        technologies: ["MongoDB"],
        repositoryUrl: "https://github.com/jordanalex/queryflow",
        liveUrl: "javascript:void(0)",
        bullets: ["Built deterministic planner."],
      },
    ],
    certifications: [
      {
        id: "crt_1",
        certificationName: "MongoDB Developer",
        issuer: "MongoDB University",
        issueDate: "2025-02",
        expirationDate: "2028-02",
        credentialId: "MDB-123",
        credentialUrl: "https://learn.mongodb.com/cert/123",
      },
    ],
    achievements: [{ id: "ach_1", text: "Winner, National Systems Hackathon" }],
    languages: [{ id: "lng_1", name: "English", proficiency: "Fluent" }],
    customSections: [
      {
        id: "custom_oss",
        title: "Open Source",
        items: [
          {
            id: "cit_1",
            heading: "Maintainer",
            subheading: "ParserLib",
            dateLabel: "2024 – Present",
            bullets: ["Maintained AST tokenizer."],
          },
        ],
      },
    ],
    sectionMeta: {
      order: [
        "custom_oss",
        "experience",
        "projects",
        "education",
        "technicalSkills",
        "summary",
        "certifications",
        "achievements",
        "languages",
      ],
      hiddenSections: ["achievements"],
      customTitles: { summary: "Career Overview" },
    },
  });

  const model = buildResumePreviewModel(draft);
  assert.equal(model.header.fullName, "Jordan Alex");
  assert.equal(model.sections.map((s) => s.key).includes("achievements"), false);
  assert.equal(model.sections[0].key, "custom_oss");
  assert.equal(model.sections[0].heading, "Open Source");
  const summarySec = model.sections.find((s) => s.key === "summary");
  assert.equal(summarySec.heading, "Career Overview");
  assert.equal(
    summarySec.text,
    "Built C++ / C# & Node.js Array<T> engine where p99 <= 5ms && Δ ≈ 0.1% 🚀."
  );

  // Safe vs unsafe project links
  const projSec = model.sections.find((s) => s.key === "projects");
  assert.equal(projSec.entries[0].links.length, 1);
  assert.equal(projSec.entries[0].links[0].href, "https://github.com/jordanalex/queryflow");

  // Date & flag formatting
  const expSec = model.sections.find((s) => s.key === "experience");
  assert.equal(expSec.entries[0].dateText, "2025-05 – Present");
  const eduSec = model.sections.find((s) => s.key === "education");
  assert.equal(eduSec.entries[0].dateText, "2023-08 – Expected May 2027");
});

test("Page proportions (A4 vs LETTER), margins, and estimated page-count math handle long content accurately", () => {
  const a4Model = buildResumePreviewModel(
    normalizeResumeDocument({ templateSettings: { pageSize: "A4", marginPreset: "normal" } })
  );
  assert.equal(a4Model.settings.pageSpec.widthPx, PAGE_SPECS.A4.widthPx);
  assert.equal(a4Model.settings.pageSpec.heightPx, PAGE_SPECS.A4.heightPx);
  // A4 usable height = 1123 - 48 - 48 = 1027
  assert.equal(a4Model.settings.usableHeightPx, 1027);
  assert.equal(calculateEstimatedPageCount(900, a4Model.settings.usableHeightPx), 1);
  assert.equal(calculateEstimatedPageCount(1029, a4Model.settings.usableHeightPx), 1);
  assert.equal(calculateEstimatedPageCount(1500, a4Model.settings.usableHeightPx), 2);
  assert.equal(calculateEstimatedPageCount(2600, a4Model.settings.usableHeightPx), 3);

  const letterModel = buildResumePreviewModel(
    normalizeResumeDocument({ templateSettings: { pageSize: "LETTER", marginPreset: "spacious" } })
  );
  assert.equal(letterModel.settings.pageSpec.widthPx, PAGE_SPECS.LETTER.widthPx);
  // LETTER height 1056 - 64 - 64 = 928
  assert.equal(letterModel.settings.usableHeightPx, 928);
  assert.equal(calculateEstimatedPageCount(950, letterModel.settings.usableHeightPx), 2);

  assert.equal(
    sanitizePreviewLink("https://github.com/abhinav/repo", "Repo").href,
    "https://github.com/abhinav/repo"
  );
});

test("Live synchronization updates preview immediately without saving, survives failed saves, and clears on RESET_SESSION", () => {
  let state = createInitialEditorState();
  state = resumeEditorReducer(state, {
    type: "OPEN_SUCCESS",
    resume: { _id: "r1", revision: 1, title: "Draft" },
  });

  // Type locally without saving -> preview immediately reflects unsaved draft
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({ ...d, summary: "Unsaved live bullet test" }),
  });
  assert.equal(
    buildResumePreviewModel(state.draft).sections[0].text,
    "Unsaved live bullet test"
  );

  // Failed save & 409 conflict preserve live preview
  state = resumeEditorReducer(state, { type: "SAVE_START", snapshot: state.draft });
  state = resumeEditorReducer(state, { type: "SAVE_ERROR", error: "Network failed" });
  assert.equal(
    buildResumePreviewModel(state.draft).sections[0].text,
    "Unsaved live bullet test"
  );

  // Session reset clears private preview data
  state = resumeEditorReducer(state, { type: "RESET_SESSION" });
  assert.equal(buildResumePreviewModel(state.draft).isEmptyDraft, true);
});
