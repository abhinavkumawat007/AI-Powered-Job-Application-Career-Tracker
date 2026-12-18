import test from "node:test";
import assert from "node:assert/strict";
import {
  BUILT_IN_SECTION_KEYS,
  FIXED_RESUME_TEMPLATE_ID,
  MAX_RESUME_PAYLOAD_BYTES,
  createEmptyResumeDraft,
  createEntryId,
} from "../src/lib/resumeTemplateSchema.js";
import {
  getUtf8ByteLength,
  inferSectionFromServerError,
  validatePartialDateString,
  validateResumeDraft,
} from "../src/lib/resumeBuilderValidation.js";
import {
  buildResumePatchPayload,
  createInitialEditorState,
  isDraftDirty,
  normalizeResumeDocument,
  reconcileSaveSuccess,
  resumeEditorReducer,
} from "../src/lib/resumeEditorState.js";

test("Schema defaults & stable entry ID format match resume-builder-v1 backend contract", () => {
  const empty = createEmptyResumeDraft();
  assert.equal(empty.title, "Untitled Resume");
  assert.equal(empty.templateId, FIXED_RESUME_TEMPLATE_ID);
  assert.equal(empty.personalInfo.email, "");
  assert.deepEqual(empty.sectionMeta.order, BUILT_IN_SECTION_KEYS);

  const id1 = createEntryId("exp");
  const id2 = createEntryId("exp");
  assert.match(id1, /^exp_[A-Za-z0-9_-]{4,}$/);
  assert.notEqual(id1, id2);
});

test("Validation preserves programming syntax/Unicode, checks partial dates/flags, IDs, URLs & UTF-8 byte ceiling", () => {
  const validDraft = normalizeResumeDocument({
    _id: "65a111111111111111111111",
    title: "Systems Engineer",
    summary: "Built C++ / C# & Node.js Array<T> engine where p99 <= 5ms && Δ ≈ 0.1% 🚀.",
    personalInfo: {
      fullName: "Jordan Alex",
      email: "jordan@example.com",
      github: "https://github.com/jordanalex",
    },
    education: [
      {
        id: "edu_1",
        institution: "State Tech",
        startDate: "2023-08",
        endDate: "Expected May 2027",
        currentlyStudying: true,
      },
    ],
    experience: [
      {
        id: "exp_1",
        organization: "Acme",
        role: "Intern",
        startDate: "05/2025",
        endDate: "Present",
        currentlyWorking: true,
        bullets: ["Optimized x <= y query paths."],
      },
    ],
  });

  const ok = validateResumeDraft(validDraft);
  assert.equal(ok.valid, true);
  assert.equal(ok.firstInvalidSection, null);

  // Date & flag validation
  assert.ok(validatePartialDateString("2024-13", { fieldLabel: "Start" }).error);
  assert.ok(
    validatePartialDateString("Present", { fieldLabel: "Issue date", allowPresent: false }).error
  );

  // Conflicting currentlyWorking + endDate focuses "experience"
  const badExp = normalizeResumeDocument({
    ...validDraft,
    experience: [
      {
        id: "exp_1",
        organization: "Acme",
        startDate: "2022-01",
        endDate: "2023-01",
        currentlyWorking: true,
      },
    ],
  });
  const expCheck = validateResumeDraft(badExp);
  assert.equal(expCheck.valid, false);
  assert.equal(expCheck.firstInvalidSection, "experience");

  // Duplicate IDs & custom section built-in collision rejected
  const dupProj = normalizeResumeDocument({
    ...validDraft,
    projects: [
      { id: "prj_same", projectName: "A" },
      { id: "prj_same", projectName: "B" },
    ],
  });
  assert.equal(validateResumeDraft(dupProj).valid, false);

  const collidingCustom = normalizeResumeDocument({
    ...validDraft,
    customSections: [{ id: "Experience", title: "Bad", items: [] }],
  });
  assert.equal(validateResumeDraft(collidingCustom).valid, false);

  // Unsafe URL schemes & embedded credentials rejected
  const badUrl = normalizeResumeDocument({
    ...validDraft,
    personalInfo: { portfolio: "javascript:alert(1)" },
  });
  assert.equal(validateResumeDraft(badUrl).valid, false);
  assert.equal(validateResumeDraft(badUrl).firstInvalidSection, "personalInfo");

  const credUrl = normalizeResumeDocument({
    ...validDraft,
    personalInfo: { portfolio: "https://user:pass@example.com" },
  });
  assert.equal(validateResumeDraft(credUrl).valid, false);

  // Multi-byte UTF-8 size enforcement (> 256KB bytes even if .length < 256k chars)
  const multibyteChar = "🚀"; // 4 UTF-8 bytes, 2 UTF-16 code units
  const largeString = multibyteChar.repeat(70000); // ~140k JS length, ~280KB UTF-8
  assert.ok(getUtf8ByteLength({ summary: largeString }) > MAX_RESUME_PAYLOAD_BYTES);
  const oversizedCheck = validateResumeDraft({
    ...validDraft,
    summary: largeString,
  });
  assert.equal(oversizedCheck.valid, false);
  assert.ok(oversizedCheck.errors.payloadSize);

  // Server error section inference
  assert.equal(
    inferSectionFromServerError("projects[0].repositoryUrl must use http"),
    "projects"
  );
  assert.equal(
    inferSectionFromServerError("customSections[0].title exceeds max", [{ id: "custom_abc" }]),
    "custom_abc"
  );
});

test("buildResumePatchPayload sends minimal diffs, preserves IDs/templates, clears overrides, and strips server root fields", () => {
  const saved = normalizeResumeDocument({
    _id: "65a111111111111111111111",
    revision: 3,
    title: "Draft 1",
    personalInfo: {
      fullName: "Jordan Alex",
      email: "jordan@example.com",
      github: "https://github.com/jordanalex",
    },
    projects: [{ id: "prj_1", projectName: "Old", bullets: ["One"] }],
    customSections: [{ id: "custom_oss", title: "OSS", items: [] }],
    sectionMeta: {
      order: [...BUILT_IN_SECTION_KEYS, "custom_oss"],
      hiddenSections: [],
      customTitles: { summary: "Profile" },
    },
  });

  // Unchanged returns null
  assert.equal(buildResumePatchPayload(saved, saved, 3), null);

  // Partial personalInfo + reset customTitles + empty projects array
  const draft = normalizeResumeDocument(saved);
  draft.personalInfo.fullName = "Jordan M. Alex";
  draft.projects = [];
  draft.sectionMeta.hiddenSections = ["languages"];
  delete draft.sectionMeta.customTitles.summary;

  const patch = buildResumePatchPayload(saved, draft, 3);
  assert.ok(patch);
  assert.equal(patch.baseRevision, 3);
  assert.equal(patch._id, undefined);
  assert.equal(patch.revision, undefined);
  assert.equal(patch.schemaVersion, undefined);
  assert.deepEqual(patch.personalInfo, { fullName: "Jordan M. Alex" });
  assert.deepEqual(patch.projects, []);
  assert.deepEqual(patch.sectionMeta.hiddenSections, ["languages"]);
  assert.deepEqual(patch.sectionMeta.customTitles, { summary: null });
  assert.equal(patch.experience, undefined);
  assert.equal(patch.templateSettings, undefined);
});

test("Editor reducer & mid-save reconciliation handle pending edits, added/deleted/reordered entries, 409 conflict, pagination, and session reset", () => {
  const initialServer = normalizeResumeDocument({
    _id: "65a111111111111111111111",
    revision: 1,
    title: "Original",
    personalInfo: { fullName: "Jordan", email: "jordan@example.com" },
    projects: [
      { id: "prj_1", projectName: "Alpha", bullets: ["Initial"] },
      { id: "prj_2", projectName: "Beta", bullets: ["Second"] },
    ],
  });

  let state = createInitialEditorState();
  state = resumeEditorReducer(state, {
    type: "LIST_SUCCESS",
    resumes: [{ _id: "r1", title: "One" }],
    pagination: { page: 1, limit: 20, total: 2, totalPages: 1 },
    append: false,
  });
  state = resumeEditorReducer(state, {
    type: "LIST_SUCCESS",
    resumes: [
      { _id: "r1", title: "One" },
      { _id: "r2", title: "Two" },
    ],
    pagination: { page: 2, limit: 20, total: 2, totalPages: 1 },
    append: true,
  });
  assert.equal(state.resumes.length, 2);

  state = resumeEditorReducer(state, { type: "OPEN_SUCCESS", resume: initialServer });
  assert.equal(state.mode, "editor");
  assert.equal(isDraftDirty(state.savedResume, state.draft), false);

  // User edits summary + hides projects (content preserved!)
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      summary: "Updated summary",
      sectionMeta: { ...d.sectionMeta, hiddenSections: ["projects"] },
    }),
  });
  assert.equal(state.draft.projects.length, 2);
  assert.equal(isDraftDirty(state.savedResume, state.draft), true);

  // Start save capturing snapshot at Rev 1
  const submittedSnapshot = state.draft;
  state = resumeEditorReducer(state, { type: "SAVE_START", snapshot: submittedSnapshot });

  // While save is in flight: edit title, add prj_3, delete prj_1, reorder remaining
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      title: "Mid-Save Title",
      projects: [
        { id: "prj_3", projectName: "Gamma Added Mid-Save", bullets: [] },
        { ...d.projects[1], projectName: "Beta Edited Mid-Save" },
      ],
    }),
  });

  // Server responds with Rev 2 for submittedSnapshot
  const serverAfterSave = normalizeResumeDocument({
    ...submittedSnapshot,
    revision: 2,
    summary: "Updated summary",
  });
  state = resumeEditorReducer(state, {
    type: "SAVE_SUCCESS",
    resume: serverAfterSave,
    unchanged: false,
  });

  assert.equal(state.revision, 2);
  assert.equal(state.draft.title, "Mid-Save Title");
  assert.equal(state.draft.projects.length, 2);
  assert.equal(state.draft.projects[0].id, "prj_3");
  assert.equal(state.draft.projects[1].id, "prj_2");
  assert.equal(state.draft.projects[1].projectName, "Beta Edited Mid-Save");
  // Still dirty because mid-save edits were not saved yet!
  assert.equal(isDraftDirty(state.savedResume, state.draft), true);

  // Test failed save preserves local edits
  state = resumeEditorReducer(state, { type: "SAVE_START", snapshot: state.draft });
  state = resumeEditorReducer(state, {
    type: "SAVE_ERROR",
    error: "Connection interrupted",
    uncertain: true,
  });
  assert.equal(state.uncertainSave, true);
  assert.equal(state.draft.title, "Mid-Save Title");

  // Test 409 conflict preserves local draft
  state = resumeEditorReducer(state, {
    type: "SAVE_CONFLICT",
    currentRevision: 4,
  });
  assert.equal(state.conflict.currentRevision, 4);
  assert.equal(state.draft.title, "Mid-Save Title");

  // Test direct reconcileSaveSuccess untouched fields adopt server values
  const directReconciled = reconcileSaveSuccess({
    submittedSnapshot: initialServer,
    serverResume: { ...initialServer, revision: 2, summary: "Server Normalized" },
    currentDraft: { ...initialServer, title: "User Mid-Save" },
  });
  assert.equal(directReconciled.title, "User Mid-Save");
  assert.equal(directReconciled.summary, "Server Normalized");

  // Session reset clears all private editor state
  state = resumeEditorReducer(state, { type: "RESET_SESSION" });
  assert.equal(state.mode, "list");
  assert.equal(state.draft, null);
  assert.equal(state.savedResume, null);
  assert.equal(state.resumes.length, 0);
});
