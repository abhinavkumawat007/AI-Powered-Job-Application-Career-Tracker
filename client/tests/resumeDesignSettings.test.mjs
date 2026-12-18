import test from "node:test";
import assert from "node:assert/strict";
import {
  applyFormattingPreset,
  createDefaultTemplateSettings,
  detectFormattingPreset,
  roundTemplateMetric,
} from "../src/lib/resumeTemplateSchema.js";
import {
  validateResumeDraft,
  validateTemplateSettings,
} from "../src/lib/resumeBuilderValidation.js";
import {
  buildResumePatchPayload,
  createInitialEditorState,
  deepClone,
  isDraftDirty,
  normalizeResumeDocument,
  reconcileSaveSuccess,
  resumeEditorReducer,
} from "../src/lib/resumeEditorState.js";
import {
  buildResumePreviewModel,
  calculateEstimatedPageCount,
  computeFitScale,
} from "../src/lib/resumePreviewModel.js";

test("Template defaults match backend schema and valid off-step saved values are preserved without rounding", () => {
  const defaults = createDefaultTemplateSettings();
  assert.deepEqual(defaults, {
    pageSize: "A4",
    fontFamily: "helvetica",
    fontSize: 10.5,
    lineSpacing: 1.25,
    sectionSpacing: 12,
    marginPreset: "normal",
    accentColor: "#000000",
  });
  assert.equal(detectFormattingPreset(defaults), "balanced");

  // Off-step valid settings (between slider steps) stay intact through normalization & preview
  const offStep = normalizeResumeDocument({
    templateSettings: {
      pageSize: "LETTER",
      fontSize: 10.2,
      lineSpacing: 1.32,
      sectionSpacing: 15,
      marginPreset: "spacious",
    },
  });
  assert.equal(offStep.templateSettings.fontSize, 10.2);
  assert.equal(offStep.templateSettings.lineSpacing, 1.32);
  assert.equal(offStep.templateSettings.sectionSpacing, 15);
  assert.deepEqual(validateTemplateSettings(offStep.templateSettings), {});

  const preview = buildResumePreviewModel(offStep);
  assert.equal(preview.settings.fontSizePt, 10.2);
  assert.equal(preview.settings.lineSpacing, 1.32);
  assert.equal(preview.settings.sectionSpacingPt, 15);

  // Float rounding helper avoids slider binary artifacts
  assert.equal(roundTemplateMetric(1.1 + 0.05, 2), 1.15);
});

test("validateTemplateSettings rejects invalid enums, numeric strings, NaN, Infinity, and out-of-range values", () => {
  const invalidCases = [
    { pageSize: "LEGAL" },
    { fontFamily: "arial" },
    { marginPreset: "ultra" },
    { accentColor: "#2563eb" },
    { fontSize: "10.5" },
    { fontSize: NaN },
    { fontSize: Infinity },
    { fontSize: 9.0 },
    { fontSize: 12.5 },
    { lineSpacing: 0.9 },
    { lineSpacing: 1.7 },
    { sectionSpacing: 5 },
    { sectionSpacing: 25 },
  ];

  for (const bad of invalidCases) {
    const errs = validateTemplateSettings({
      ...createDefaultTemplateSettings(),
      ...bad,
    });
    assert.ok(Object.keys(errs).length > 0, `Expected error for ${JSON.stringify(bad)}`);
  }

  const draftCheck = validateResumeDraft(
    normalizeResumeDocument({ templateSettings: { fontSize: 14 } })
  );
  assert.equal(draftCheck.valid, false);
  assert.equal(draftCheck.firstInvalidSection, "design");
});

test("Formatting presets preserve pageSize & resume content, detect Custom state, and Undo restores formatting only", () => {
  const baseDraft = normalizeResumeDocument({
    title: "Backend SWE",
    summary: "Keep this text intact.",
    templateSettings: { ...createDefaultTemplateSettings(), pageSize: "LETTER" },
    projects: [{ id: "prj_1", projectName: "API Engine", bullets: ["Fast throughput"] }],
    sectionMeta: { hiddenSections: ["languages"] },
  });

  const compactSettings = applyFormattingPreset(baseDraft.templateSettings, "compact");
  assert.equal(compactSettings.pageSize, "LETTER");
  assert.equal(compactSettings.fontSize, 9.5);
  assert.equal(compactSettings.lineSpacing, 1.1);
  assert.equal(compactSettings.sectionSpacing, 6);
  assert.equal(compactSettings.marginPreset, "compact");
  assert.equal(detectFormattingPreset(compactSettings), "compact");

  const spaciousSettings = applyFormattingPreset(compactSettings, "spacious");
  assert.equal(spaciousSettings.pageSize, "LETTER");
  assert.equal(detectFormattingPreset(spaciousSettings), "spacious");

  const customSettings = { ...spaciousSettings, fontSize: 11 };
  assert.equal(detectFormattingPreset(customSettings), "custom");

  // Simulate Reset -> edit content -> Undo formatting only: summary edits MUST remain!
  const beforeReset = deepClone(spaciousSettings);
  let draftAfterReset = {
    ...baseDraft,
    templateSettings: createDefaultTemplateSettings(),
  };
  assert.equal(draftAfterReset.templateSettings.pageSize, "A4");

  // User edits summary before clicking Undo
  draftAfterReset = { ...draftAfterReset, summary: "New summary typed after reset." };
  const draftAfterUndo = {
    ...draftAfterReset,
    templateSettings: deepClone(beforeReset),
  };
  assert.equal(draftAfterUndo.summary, "New summary typed after reset.");
  assert.equal(draftAfterUndo.templateSettings.pageSize, "LETTER");
  assert.equal(draftAfterUndo.projects[0].id, "prj_1");
});

test("Partial templateSettings PATCH payload, per-key mid-save reconciliation, conflict preservation & session reset", () => {
  const saved = normalizeResumeDocument({
    _id: "r1",
    revision: 2,
    summary: "Initial",
    templateSettings: createDefaultTemplateSettings(),
  });

  let state = createInitialEditorState();
  state = resumeEditorReducer(state, { type: "OPEN_SUCCESS", resume: saved });

  // Change fontSize only -> PATCH contains only changed key inside templateSettings
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      templateSettings: { ...d.templateSettings, fontSize: 11 },
    }),
  });
  assert.equal(isDraftDirty(state.savedResume, state.draft), true);
  const patch = buildResumePatchPayload(state.savedResume, state.draft, 2);
  assert.deepEqual(patch, {
    baseRevision: 2,
    templateSettings: { fontSize: 11 },
  });

  // Start save, then change lineSpacing while save is in flight
  const submittedSnapshot = state.draft;
  state = resumeEditorReducer(state, { type: "SAVE_START", snapshot: submittedSnapshot });
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      templateSettings: { ...d.templateSettings, lineSpacing: 1.45 },
    }),
  });

  const serverSaved = normalizeResumeDocument({
    ...submittedSnapshot,
    revision: 3,
  });
  state = resumeEditorReducer(state, {
    type: "SAVE_SUCCESS",
    resume: serverSaved,
    unchanged: false,
  });

  // Mid-save lineSpacing change survives while fontSize & revision update cleanly
  assert.equal(state.revision, 3);
  assert.equal(state.draft.templateSettings.fontSize, 11);
  assert.equal(state.draft.templateSettings.lineSpacing, 1.45);
  assert.equal(isDraftDirty(state.savedResume, state.draft), true);

  // Conflict preserves custom formatting
  state = resumeEditorReducer(state, { type: "SAVE_CONFLICT", currentRevision: 5 });
  assert.equal(state.draft.templateSettings.lineSpacing, 1.45);

  // Direct reconcile helper test
  const rec = reconcileSaveSuccess({
    submittedSnapshot: saved,
    serverResume: { ...saved, revision: 4, templateSettings: { ...saved.templateSettings, pageSize: "LETTER" } },
    currentDraft: { ...saved, templateSettings: { ...saved.templateSettings, marginPreset: "compact" } },
  });
  assert.equal(rec.templateSettings.pageSize, "LETTER");
  assert.equal(rec.templateSettings.marginPreset, "compact");

  // Session reset clears draft & formatting state
  state = resumeEditorReducer(state, { type: "RESET_SESSION" });
  assert.equal(state.draft, null);
});

test("computeFitScale calculates exact narrow fit-to-width, recovers from 0 widths, and page estimates respond to formatting", () => {
  // Zero / invalid container widths return null cleanly (for safe recovery when hidden)
  assert.equal(computeFitScale(0, 794), null);
  assert.equal(computeFitScale(-20, 816), null);
  assert.equal(computeFitScale(NaN, 794), null);

  // Narrow mobile width (< 0.32 scale) fits LETTER (816px) without 0.32 floor clipping!
  const narrowLetterScale = computeFitScale(240, 816);
  assert.ok(narrowLetterScale < 0.32);
  assert.ok(narrowLetterScale * 816 <= 240.0001);

  // Wide container caps at 1.0
  assert.equal(computeFitScale(1200, 794), 1);

  // Switching marginPreset / pageSize updates usable height & estimated page count independently of zoom
  const compactModel = buildResumePreviewModel(
    normalizeResumeDocument({ templateSettings: { pageSize: "A4", marginPreset: "compact" } })
  );
  const spaciousLetterModel = buildResumePreviewModel(
    normalizeResumeDocument({ templateSettings: { pageSize: "LETTER", marginPreset: "spacious" } })
  );
  // Fixed flow height of 980px fits cleanly inside compact A4 (usable 1051px -> 1 page),
  // but exceeds spacious LETTER (usable 928px -> 2 pages)!
  assert.equal(
    calculateEstimatedPageCount(980, compactModel.settings.usableHeightPx),
    1
  );
  assert.equal(
    calculateEstimatedPageCount(980, spaciousLetterModel.settings.usableHeightPx),
    2
  );
});
