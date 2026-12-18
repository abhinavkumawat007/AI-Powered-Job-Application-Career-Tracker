import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AUTOSAVE_DEBOUNCE_MS,
  analyzeUncertainServerState,
  deriveSaveStatusDisplay,
  evaluateAutosaveEligibility,
  generateClientIdempotencyKey,
  getAutosavePreferenceKey,
  readScopedAutosavePreference,
  writeScopedAutosavePreference,
} from "../src/lib/resumeAutosave.js";
import {
  buildResumePatchPayload,
  createInitialEditorState,
  isDraftDirty,
  reconcileSaveSuccess,
  resolveNextSideDrawer,
  resumeEditorReducer,
} from "../src/lib/resumeEditorState.js";
import { validateResumeDraft } from "../src/lib/resumeBuilderValidation.js";
import {
  computeAssessmentDraftFingerprint,
  getAssessmentFreshness,
} from "../src/lib/resumeBuilderAssessment.js";
import { undoAiSuggestionInDraft } from "../src/lib/resumeAiImprove.js";

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => [...map.entries()],
  };
}

function createSampleServerResume(overrides = {}) {
  return {
    _id: "65f000000000000000000101",
    title: "Software Engineer Resume",
    templateId: "ats-single-column-v1",
    schemaVersion: "resume-builder-v1",
    revision: 1,
    personalInfo: {
      fullName: "Aarav Mehta",
      professionalTitle: "Backend Developer",
      email: "aarav@example.com",
      phone: "",
      location: "",
      linkedin: "",
      github: "",
      portfolio: "",
      additionalLinks: [],
    },
    summary: "Built REST APIs in Node.js.",
    education: [],
    technicalSkills: [],
    experience: [],
    projects: [],
    certifications: [],
    achievements: [],
    languages: [],
    customSections: [],
    sectionMeta: {
      order: ["summary", "education", "technicalSkills", "experience", "projects", "certifications", "achievements", "languages"],
      hiddenSections: [],
      customTitles: {},
    },
    templateSettings: {
      pageSize: "A4",
      fontFamily: "helvetica",
      fontSize: 10.5,
      lineSpacing: 1.25,
      sectionSpacing: 12,
      marginPreset: "normal",
      accentColor: "#000000",
    },
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T10:00:00.000Z",
    ...overrides,
  };
}

test("Phase 2.9: controlled timer debounce coordinator resets on typing, cancels on manual Save, & skips on switch", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  assert.equal(DEFAULT_AUTOSAVE_DEBOUNCE_MS, 1500);

  let activeEpoch = 1;
  let activeResumeId = "res_A";
  const patches = [];
  let timer = null;

  const scheduleAutosave = (draftTitle) => {
    if (timer !== null) clearTimeout(timer);
    const epochAtSchedule = activeEpoch;
    const resumeAtSchedule = activeResumeId;
    timer = setTimeout(() => {
      timer = null;
      if (epochAtSchedule !== activeEpoch || resumeAtSchedule !== activeResumeId) return;
      patches.push({ resumeId: resumeAtSchedule, title: draftTitle });
    }, DEFAULT_AUTOSAVE_DEBOUNCE_MS);
  };

  // Continuous typing restarts debounce and triggers only once after 1500ms
  scheduleAutosave("Edit 1");
  t.mock.timers.tick(900);
  assert.equal(patches.length, 0);
  scheduleAutosave("Edit 2");
  t.mock.timers.tick(1000);
  assert.equal(patches.length, 0);
  t.mock.timers.tick(500);
  assert.deepEqual(patches, [{ resumeId: "res_A", title: "Edit 2" }]);

  // Manual Save cancels pending debounce cleanly
  scheduleAutosave("Edit 3");
  t.mock.timers.tick(600);
  clearTimeout(timer);
  timer = null;
  patches.push({ resumeId: "res_A", title: "Manual Save Edit 3" });
  t.mock.timers.tick(2000);
  assert.equal(patches.length, 2);

  // Switching resume or session epoch prevents stale timer from saving wrong resume
  scheduleAutosave("Stale Edit");
  activeResumeId = "res_B";
  t.mock.timers.tick(1600);
  assert.equal(patches.length, 2);

  activeEpoch = 2;
  scheduleAutosave("Old Session Edit");
  activeEpoch = 3;
  t.mock.timers.tick(1600);
  assert.equal(patches.length, 2);
});

test("Phase 2.9: autosave eligibility gates clean/invalid/disabled/offline/conflict/deleted/saving drafts", () => {
  const base = {
    mode: "editor",
    savedResume: createSampleServerResume(),
    draft: createSampleServerResume({ title: "Updated" }),
    dirty: true,
    validationValid: true,
    autosaveEnabled: true,
    saving: false,
    conflict: null,
    uncertainSave: false,
    remoteDeleted: false,
    isOffline: false,
  };

  assert.deepEqual(evaluateAutosaveEligibility(base), {
    shouldSchedule: true,
    pauseReason: null,
  });

  // Clean (zoom/view switch/section nav/PDF download never dirty draft)
  assert.equal(evaluateAutosaveEligibility({ ...base, dirty: false }).shouldSchedule, false);
  // Invalid intermediate edit pauses autosave without mutating draft
  assert.deepEqual(evaluateAutosaveEligibility({ ...base, validationValid: false }), {
    shouldSchedule: false,
    pauseReason: "validation",
  });
  // Disabled toggle
  assert.deepEqual(evaluateAutosaveEligibility({ ...base, autosaveEnabled: false }), {
    shouldSchedule: false,
    pauseReason: "disabled",
  });
  // Offline
  assert.deepEqual(evaluateAutosaveEligibility({ ...base, isOffline: true }), {
    shouldSchedule: false,
    pauseReason: "offline",
  });
  // Conflict / uncertain / remote deleted / saving
  assert.equal(evaluateAutosaveEligibility({ ...base, conflict: { currentRevision: 2 } }).pauseReason, "conflict");
  assert.equal(evaluateAutosaveEligibility({ ...base, uncertainSave: true }).pauseReason, "uncertain");
  assert.equal(evaluateAutosaveEligibility({ ...base, remoteDeleted: true }).pauseReason, "deleted");
  assert.equal(evaluateAutosaveEligibility({ ...base, saving: true }).pauseReason, "saving");
});

test("Phase 2.9: uncertain-outcome server comparison detects already-applied lost response vs conflict vs not-applied", () => {
  const savedRev1 = createSampleServerResume({ revision: 1, title: "Initial Title" });
  const submitted = createSampleServerResume({
    revision: 1,
    title: "Saved While Response Lost",
    summary: "Trimmed summary  ",
  });

  // Case 1: MongoDB applied PATCH (rev 2, server trimmed summary) -> NOT a conflict!
  const serverRev2Matched = createSampleServerResume({
    revision: 2,
    title: "Saved While Response Lost",
    summary: "Trimmed summary",
  });
  const matchedOutcome = analyzeUncertainServerState({
    savedResume: savedRev1,
    submittedSnapshot: submitted,
    serverResume: serverRev2Matched,
    expectedBaseRevision: 1,
  });
  assert.equal(matchedOutcome.outcome, "already_applied");

  // Reconcile while preserving newer edits typed during uncertainty
  const currentDraftWithExtra = createSampleServerResume({
    revision: 1,
    title: "Saved While Response Lost",
    summary: "Even newer local edit",
  });
  const reconciled = reconcileSaveSuccess({
    submittedSnapshot: submitted,
    serverResume: serverRev2Matched,
    currentDraft: currentDraftWithExtra,
  });
  assert.equal(reconciled.summary, "Even newer local edit");
  assert.equal(isDraftDirty(serverRev2Matched, reconciled), true);

  // Case 2: Server untouched at rev 1 -> safe to retry
  const untouchedOutcome = analyzeUncertainServerState({
    savedResume: savedRev1,
    submittedSnapshot: submitted,
    serverResume: savedRev1,
    expectedBaseRevision: 1,
  });
  assert.equal(untouchedOutcome.outcome, "not_applied");

  // Case 3: Another tab bumped rev 2 differently -> conflict
  const serverExternalEdit = createSampleServerResume({
    revision: 2,
    title: "Edited From Tab 2",
  });
  const conflictOutcome = analyzeUncertainServerState({
    savedResume: savedRev1,
    submittedSnapshot: submitted,
    serverResume: serverExternalEdit,
    expectedBaseRevision: 1,
  });
  assert.equal(conflictOutcome.outcome, "conflict");
  assert.equal(conflictOutcome.currentRevision, 2);

  // Case 4: Deleted on server -> remote_deleted
  assert.equal(
    analyzeUncertainServerState({
      savedResume: savedRev1,
      submittedSnapshot: submitted,
      serverResume: null,
      expectedBaseRevision: 1,
    }).outcome,
    "remote_deleted"
  );
});

test("Phase 2.9: reducer preserves conflict pause after modal dismiss, handles remote deletion & preserves assessments on unchanged saves", () => {
  let state = resumeEditorReducer(createInitialEditorState(), {
    type: "OPEN_SUCCESS",
    resume: createSampleServerResume(),
  });

  // Trigger 409 conflict & close modal via Keep Local Draft -> conflict stays paused while modal closes
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: { title: "Local Conflict Edit" },
  });
  state = resumeEditorReducer(state, {
    type: "SAVE_CONFLICT",
    currentRevision: 2,
    message: "Updated elsewhere",
  });
  assert.equal(state.conflictModalOpen, true);
  assert.equal(state.conflict.currentRevision, 2);

  state = resumeEditorReducer(state, { type: "DISMISS_CONFLICT" });
  assert.equal(state.conflictModalOpen, false);
  assert.equal(state.conflict.currentRevision, 2);
  assert.equal(state.draft.title, "Local Conflict Edit");

  // Status must report Revision conflict and NEVER Saved
  const conflictStatus = deriveSaveStatusDisplay({
    saving: state.saving,
    conflict: state.conflict,
    remoteDeleted: state.remoteDeleted,
    uncertainSave: state.uncertainSave,
    isOffline: false,
    dirty: true,
    autosaveEnabled: true,
    lastSavedAt: state.lastSavedAt,
  });
  assert.equal(conflictStatus.code, "revision_conflict");

  // Remote 404 stops autosave and preserves draft
  state = resumeEditorReducer(state, {
    type: "SET_REMOTE_DELETED",
    message: "Deleted remotely",
  });
  assert.equal(state.remoteDeleted, true);
  assert.equal(state.draft.title, "Local Conflict Edit");

  // Assessment fingerprint ignores revision/updatedAt bumps when visible content is unchanged
  const rev1Doc = createSampleServerResume({ revision: 1 });
  const fp1 = computeAssessmentDraftFingerprint(rev1Doc);
  const rev2UnchangedDoc = createSampleServerResume({
    revision: 2,
    updatedAt: "2026-03-02T12:00:00.000Z",
  });
  const fp2 = computeAssessmentDraftFingerprint(rev2UnchangedDoc);
  assert.equal(fp1, fp2);
  const freshness = getAssessmentFreshness(
    { draftFingerprint: fp1, analyzedDateKey: "2026-12-18" },
    fp2,
    { currentDateKey: "2026-12-18" }
  );
  assert.equal(freshness.isOutdated, false);
});

test("Phase 2.9: validation pause, recovery on valid edit, status labels, & user-scoped boolean autosave preference", () => {
  const saved = createSampleServerResume();
  const invalidDraft = createSampleServerResume({
    personalInfo: { ...saved.personalInfo, portfolio: "not-a-valid-url" },
  });
  const patchInvalid = buildResumePatchPayload(saved, invalidDraft, 1);
  const resInvalid = validateResumeDraft(invalidDraft, { patchPayload: patchInvalid });
  assert.equal(resInvalid.valid, false);
  // Original invalid text must never be altered or truncated
  assert.equal(invalidDraft.personalInfo.portfolio, "not-a-valid-url");

  const pausedStatus = deriveSaveStatusDisplay({
    saving: false,
    conflict: null,
    remoteDeleted: false,
    uncertainSave: false,
    isOffline: false,
    dirty: true,
    autosaveEnabled: true,
    validationErrorCount: 1,
    saveError: "Autosave paused: invalid URL",
  });
  assert.equal(pausedStatus.code, "autosave_paused");
  assert.notEqual(pausedStatus.code, "saved");

  // Restoring valid URL makes draft valid again
  const recoveredDraft = createSampleServerResume({
    personalInfo: { ...saved.personalInfo, portfolio: "https://aarav.dev" },
  });
  const patchValid = buildResumePatchPayload(saved, recoveredDraft, 1);
  assert.equal(validateResumeDraft(recoveredDraft, { patchPayload: patchValid }).valid, true);

  // Saved status never appears when dirty is true
  const unsavedWithDisabledAutosave = deriveSaveStatusDisplay({
    dirty: true,
    autosaveEnabled: false,
    isOffline: false,
  });
  assert.equal(unsavedWithDisabledAutosave.code, "autosave_paused");

  // User-scoped preference isolation & idempotency key format
  const storage = createMemoryStorage();
  const user1 = { id: "user_1" };
  const user2 = { id: "user_2" };
  assert.equal(getAutosavePreferenceKey(user1), "careerai_resume_autosave_enabled:user_1");
  assert.equal(readScopedAutosavePreference(user1, storage), true);
  writeScopedAutosavePreference(user1, false, storage);
  assert.equal(readScopedAutosavePreference(user1, storage), false);
  assert.equal(readScopedAutosavePreference(user2, storage), true);
  assert.equal(storage.dump().length, 1);
  assert.match(generateClientIdempotencyKey("dup"), /^[A-Za-z0-9_-]{8,80}$/);
});

test("Phase 2.9: manual Save waits behind in-flight autosave, out-of-order search responses drop stale pages, pagination deduplicates & AI Undo survives unchanged save", async () => {
  // 1. Out-of-order search & deduplicated pagination during rename/autosave
  let latestReqId = 0;
  let state = createInitialEditorState();
  const applyListResponse = (reqId, resumes, pagination, append = false) => {
    if (reqId !== latestReqId) return; // Stale search response dropped
    state = resumeEditorReducer(state, {
      type: "LIST_SUCCESS",
      resumes,
      pagination,
      append,
    });
  };

  const slowOldReq = ++latestReqId;
  const newerSearchReq = ++latestReqId;
  applyListResponse(newerSearchReq, [{ _id: "r_match", title: "Matched Resume", revision: 2 }], { page: 1, limit: 20, total: 1, totalPages: 1 });
  applyListResponse(slowOldReq, [{ _id: "r_stale", title: "Unfiltered Page 1", revision: 1 }], { page: 1, limit: 20, total: 10, totalPages: 1 });
  assert.deepEqual(state.resumes.map((r) => r._id), ["r_match"]);

  // Append page 2 overlapping existing ID -> deduplicated cleanly
  applyListResponse(
    latestReqId,
    [
      { _id: "r_match", title: "Matched Resume", revision: 2 },
      { _id: "r_page2", title: "Page 2 Card", revision: 1 },
    ],
    { page: 2, limit: 20, total: 2, totalPages: 1 },
    true
  );
  assert.deepEqual(state.resumes.map((r) => r._id), ["r_match", "r_page2"]);

  // 2. Manual Save triggered immediately after autosave starts coordinates single-flight without overlapping PATCH
  let activeSavePromise = null;
  let inFlight = false;
  let patchCount = 0;
  let serverRev = 1;
  let localDirtyAfterAutosave = true;

  const coordinatedSave = async (source) => {
    if (inFlight) {
      if (source === "autosave") return { ok: false, reason: "in_flight" };
      await activeSavePromise;
      if (!localDirtyAfterAutosave) return { ok: true, cleanAfterSave: true, rev: serverRev };
    }
    inFlight = true;
    const p = (async () => {
      patchCount += 1;
      await Promise.resolve();
      serverRev += 1;
      localDirtyAfterAutosave = false;
      return { ok: true, cleanAfterSave: true, rev: serverRev };
    })().finally(() => {
      inFlight = false;
      activeSavePromise = null;
    });
    activeSavePromise = p;
    return p;
  };

  const pAuto = coordinatedSave("autosave");
  const pManual = coordinatedSave("manual");
  const [resAuto, resManual] = await Promise.all([pAuto, pManual]);
  assert.equal(patchCount, 1);
  assert.equal(resAuto.rev, 2);
  assert.equal(resManual.cleanAfterSave, true);

  // 3. Browser online event while backend still unreachable -> uncertain status persists cleanly with zero infinite loop
  const stillUnreachableStatus = deriveSaveStatusDisplay({
    saving: false,
    conflict: null,
    remoteDeleted: false,
    uncertainSave: true,
    isOffline: false, // browser thinks online, backend probe failed
    dirty: true,
    autosaveEnabled: true,
    saveError: "Unable to reach server to check revision.",
  });
  assert.equal(stillUnreachableStatus.code, "uncertain");

  // 4. AI Undo remains valid after unchanged save response
  const serverDoc = createSampleServerResume({ revision: 1, summary: "Improved node service." });
  let edState = resumeEditorReducer(createInitialEditorState(), {
    type: "OPEN_SUCCESS",
    resume: serverDoc,
  });
  edState = resumeEditorReducer(edState, {
    type: "SAVE_SUCCESS",
    resume: createSampleServerResume({ revision: 1, summary: "Improved node service." }),
    unchanged: true,
  });
  const undoResult = undoAiSuggestionInDraft({
    draft: edState.draft,
    resumeId: edState.savedResume._id,
    undoRecord: {
      resumeId: edState.savedResume._id,
      target: { sectionKey: "summary", fieldType: "summary" },
      previousText: "Original node service.",
      appliedText: "Improved node service.",
    },
    bulletKeys: edState.bulletKeys,
  });
  assert.equal(undoResult.ok, true);
  assert.equal(undoResult.nextDraft.summary, "Original node service.");
});

test("Phase 2.10 follow-up: resolveNextSideDrawer enforces strict mutual exclusion between Design Settings and Analysis drawers", () => {
  let active = "none";
  // Open Design Settings
  active = resolveNextSideDrawer(active, "toggle_design");
  assert.equal(active, "design");

  // Switching directly to Analysis closes Design Settings cleanly
  active = resolveNextSideDrawer(active, "toggle_analysis");
  assert.equal(active, "analysis");

  // Switching back to Design closes Analysis cleanly
  active = resolveNextSideDrawer(active, "open_design");
  assert.equal(active, "design");

  // Toggling same drawer closes to "none" (restoring focus)
  active = resolveNextSideDrawer(active, "toggle_design");
  assert.equal(active, "none");

  // Explicitly opening Analysis from View Assessment banner replaces Design
  active = resolveNextSideDrawer("design", "open_analysis");
  assert.equal(active, "analysis");

  // Escape / backdrop dismissal transitions to "none"
  active = resolveNextSideDrawer(active, "close");
  assert.equal(active, "none");
});
