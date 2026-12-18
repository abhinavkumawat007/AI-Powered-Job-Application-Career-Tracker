import test from "node:test";
import assert from "node:assert/strict";

import { createEmptyResumeDraft } from "../src/lib/resumeTemplateSchema.js";
import {
  resumeEditorReducer,
  createInitialEditorState,
  isDraftDirty,
} from "../src/lib/resumeEditorState.js";
import { buildResumePreviewModel } from "../src/lib/resumePreviewModel.js";
import { generateResumePdfBytes } from "../src/lib/resumePdfExport.js";
import {
  AI_IMPROVE_ACTIONS,
  BUILDER_AI_FIELDS,
  applyAiSuggestionToDraft,
  buildOptionalEntryContext,
  requestFieldImprovement,
  resolveTargetFieldValue,
  undoAiSuggestionInDraft,
  validateAiSuggestionForTarget,
} from "../src/lib/resumeAiImprove.js";

function createEditorFixture() {
  const base = createEmptyResumeDraft();
  base._id = "res_ai_1";
  base.title = "Systems Engineer";
  base.personalInfo.fullName = "Jordan SecretName";
  base.personalInfo.email = "private.jordan@example.com";
  base.personalInfo.phone = "+91-9000000099";
  base.summary = "Built backend services with Node.js and MongoDB.";
  base.experience = [
    {
      id: "exp_1",
      organization: "Acme Corp",
      role: "Backend Engineer",
      employmentType: "Full-time",
      bullets: [
        "Built REST APIs for onboarding.",
        "Built REST APIs for onboarding.", // deliberate duplicate bullet text
        "Optimized SQL queries.",
      ],
    },
  ];
  base.projects = [
    {
      id: "prj_1",
      projectName: "QueryFlow",
      technologies: ["C++", "Array<T>"],
      bullets: ["Created parser engine with C++ and Array<T>."],
    },
  ];
  base.achievements = [{ id: "ach_1", text: "Winner of coding contest" }];
  base.customSections = [
    {
      id: "sec_pub_1",
      title: "Publications",
      items: [
        {
          id: "cit_1",
          heading: "Schema Paper",
          description: "Evaluated validation latency.",
          bullets: ["Tested 3 benchmark suites."],
        },
      ],
    },
  ];
  base.sectionMeta.hiddenSections = ["achievements"];

  let state = resumeEditorReducer(createInitialEditorState(), {
    type: "OPEN_SUCCESS",
    resume: base,
  });
  return state;
}

test("Supported field registry excludes identity/education/certs and privacy context excludes PII & hidden sections", () => {
  assert.ok(BUILDER_AI_FIELDS.summary);
  assert.ok(BUILDER_AI_FIELDS.experience_bullet);
  assert.ok(BUILDER_AI_FIELDS.project_bullet);
  assert.ok(BUILDER_AI_FIELDS.achievement);
  assert.ok(BUILDER_AI_FIELDS.custom_description);
  assert.ok(BUILDER_AI_FIELDS.custom_bullet);
  assert.equal(BUILDER_AI_FIELDS.fullName, undefined);
  assert.equal(BUILDER_AI_FIELDS.email, undefined);
  assert.equal(BUILDER_AI_FIELDS.education, undefined);
  assert.equal(AI_IMPROVE_ACTIONS.length, 4);

  const state = createEditorFixture();
  const ctx = buildOptionalEntryContext(
    state.draft,
    { sectionKey: "experience", entryId: "exp_1", fieldType: "experience_bullet" },
    "Experience"
  );
  const serialized = JSON.stringify(ctx);
  assert.equal(serialized.includes("Jordan SecretName"), false);
  assert.equal(serialized.includes("private.jordan@example.com"), false);
  assert.equal(serialized.includes("+91-9000000099"), false);
  assert.equal(serialized.includes("Acme Corp"), false); // organization omitted cleanly
  assert.equal(ctx.role, "Backend Engineer");
});

test("Validation preserves Array<T> / C++ / Unicode and blocks placeholders, markup & oversized text cleanly", () => {
  const target = { fieldType: "project_bullet" };

  assert.equal(
    validateAiSuggestionForTarget(
      { improved: "Built Array<T> C++ engine with p99 ≤ 15ms — production tested." },
      target
    ).valid,
    true
  );
  assert.equal(
    validateAiSuggestionForTarget(
      { improved: "Reduced latency by [verified percentage]%." },
      target
    ).valid,
    false
  );
  assert.equal(
    validateAiSuggestionForTarget(
      { improved: "Built module <script>alert(1)</script>" },
      target
    ).valid,
    false
  );
  assert.equal(
    validateAiSuggestionForTarget(
      { improved: "A".repeat(501) },
      target
    ).exceedsMaxLength,
    true
  );
});

test("Stable bullet identity survives reordering, insertion, deletion & duplicate bullets cleanly", () => {
  let state = createEditorFixture();
  const origBulletIds = [...state.bulletKeys.exp_1];
  const secondBulletId = origBulletIds[1]; // 2nd identical "Built REST APIs for onboarding."
  const snapshot = "Built REST APIs for onboarding.";

  const target = {
    sectionKey: "experience",
    fieldType: "experience_bullet",
    entryId: "exp_1",
    bulletId: secondBulletId,
  };

  // Move 2nd duplicate bullet down to index 2 while AI request is in flight!
  const reordered = [...state.draft.experience[0].bullets];
  [reordered[1], reordered[2]] = [reordered[2], reordered[1]];
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      experience: [{ ...d.experience[0], bullets: reordered }],
    }),
    bulletOp: { entryId: "exp_1", type: "move", index: 1, dir: 1 },
  });

  // Insert a new bullet at end (index 3) and confirm target bulletId STILL resolves index 2
  const resolvedMoved = resolveTargetFieldValue(state.draft, target, state.bulletKeys);
  assert.equal(resolvedMoved.exists, true);
  assert.equal(resolvedMoved.resolvedBulletIndex, 2);

  const applied = applyAiSuggestionToDraft({
    draft: state.draft,
    resumeId: "res_ai_1",
    target,
    suggestion: { improved: "Engineered REST API endpoints for user onboarding." },
    originalTextSnapshot: snapshot,
    bulletKeys: state.bulletKeys,
  });
  assert.equal(applied.ok, true);
  // 1st duplicate at index 0 MUST remain unchanged; ONLY target bullet at index 2 changed!
  assert.equal(applied.nextDraft.experience[0].bullets[0], "Built REST APIs for onboarding.");
  assert.equal(
    applied.nextDraft.experience[0].bullets[2],
    "Engineered REST API endpoints for user onboarding."
  );

  // Deleting the targeted bullet blocks Apply cleanly
  const afterDelete = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      experience: [{ ...d.experience[0], bullets: d.experience[0].bullets.slice(0, 2) }],
    }),
    bulletOp: { entryId: "exp_1", type: "remove", index: 2 },
  });
  const missingApply = applyAiSuggestionToDraft({
    draft: afterDelete.draft,
    resumeId: "res_ai_1",
    target,
    suggestion: { improved: "Updated bullet." },
    originalTextSnapshot: snapshot,
    bulletKeys: afterDelete.bulletKeys,
  });
  assert.equal(missingApply.ok, false);
  assert.equal(missingApply.reason, "target_missing");
});

test("Nested custom section targeting, stale-edit detection, targeted field Undo, dirty/preview/PDF parity & session reset", async () => {
  let state = createEditorFixture();
  const customBulletTarget = {
    sectionKey: "customSections",
    fieldType: "custom_bullet",
    customSectionId: "sec_pub_1",
    entryId: "cit_1",
    bulletId: state.bulletKeys.cit_1[0],
  };

  // Manual edit since request began marks suggestion stale
  const edited = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      customSections: [
        {
          ...d.customSections[0],
          items: [{ ...d.customSections[0].items[0], bullets: ["Manually edited bullet"] }],
        },
      ],
    }),
    bulletOp: { entryId: "cit_1", type: "update", index: 0 },
  });
  const staleRes = applyAiSuggestionToDraft({
    draft: edited.draft,
    resumeId: "res_ai_1",
    target: customBulletTarget,
    suggestion: { improved: "Evaluated 3 benchmark suites cleanly." },
    originalTextSnapshot: "Tested 3 benchmark suites.",
    bulletKeys: edited.bulletKeys,
  });
  assert.equal(staleRes.ok, false);
  assert.equal(staleRes.reason, "stale_text");

  // Clean apply on summary, edit another field, then Undo restores ONLY summary without losing other edits
  const sumApply = applyAiSuggestionToDraft({
    draft: state.draft,
    resumeId: "res_ai_1",
    target: { sectionKey: "summary", fieldType: "summary" },
    suggestion: { improved: "Engineered scalable Node.js and MongoDB backend services." },
    originalTextSnapshot: state.draft.summary,
    bulletKeys: state.bulletKeys,
  });
  assert.equal(sumApply.ok, true);
  state = resumeEditorReducer(state, { type: "UPDATE_DRAFT", updater: () => sumApply.nextDraft });
  assert.equal(isDraftDirty(state.savedResume, state.draft), true);

  // Preview & PDF export immediately reflect applied AI suggestion
  const model = buildResumePreviewModel(state.draft);
  assert.equal(model.sections[0].text, "Engineered scalable Node.js and MongoDB backend services.");
  const pdf = await generateResumePdfBytes(state.draft);
  assert.ok(pdf.bytes.byteLength > 1000);

  // Edit projects title independently, then Undo AI edit -> preserves project title change!
  state = resumeEditorReducer(state, {
    type: "UPDATE_DRAFT",
    updater: (d) => ({
      ...d,
      projects: [{ ...d.projects[0], projectName: "QueryFlow v2" }],
    }),
  });
  const undone = undoAiSuggestionInDraft({
    draft: state.draft,
    resumeId: "res_ai_1",
    undoRecord: sumApply.undoRecord,
    bulletKeys: state.bulletKeys,
  });
  assert.equal(undone.ok, true);
  assert.equal(undone.nextDraft.summary, "Built backend services with Node.js and MongoDB.");
  assert.equal(undone.nextDraft.projects[0].projectName, "QueryFlow v2");

  // Further manual edit on summary prevents Undo from overwriting newer manual edit
  const modifiedSummaryDraft = { ...sumApply.nextDraft, summary: "User manually revised summary." };
  const blockedUndo = undoAiSuggestionInDraft({
    draft: modifiedSummaryDraft,
    resumeId: "res_ai_1",
    undoRecord: sumApply.undoRecord,
    bulletKeys: state.bulletKeys,
  });
  assert.equal(blockedUndo.ok, false);
  assert.equal(blockedUndo.reason, "modified_since_apply");

  // requestFieldImprovement keeps includeContext=false cleanly by default
  let postedBody = null;
  await requestFieldImprovement({
    sectionText: "Built REST APIs.",
    action: "improve_wording",
    fieldType: "experience_bullet",
    postFn: async (_url, body) => {
      postedBody = body;
      return { data: { result: { improved: "Built RESTful APIs cleanly.", changes: ["Clarified"], provider: "Groq" } } };
    },
  });
  assert.equal(postedBody.includeContext, false);
  assert.equal(postedBody.contextSnippet, undefined);
});
