import test from "node:test";
import assert from "node:assert/strict";

import {
  assignUnmappedBlockToDraft,
  buildImportExportWarnings,
  evaluateImportReadiness,
  normalizeImportedDraftForReview,
  resolveImportIdempotencyKey,
  validateImportPdfFile,
} from "../src/lib/resumeImportState.js";
import { RESUME_LIMITS } from "../src/lib/resumeTemplateSchema.js";

test("Client file validation rejects non-PDF, empty, and >5MB files while accepting valid PDFs", () => {
  assert.equal(validateImportPdfFile({ name: "cv.pdf", type: "application/pdf", size: 2048 }).valid, true);
  assert.equal(validateImportPdfFile({ name: "cv.pdf", type: "application/pdf", size: 0 }).valid, false);
  assert.equal(
    validateImportPdfFile({
      name: "huge.pdf",
      type: "application/pdf",
      size: 5 * 1024 * 1024 + 1,
    }).valid,
    false
  );
  assert.equal(
    validateImportPdfFile({
      name: "resume.docx",
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      size: 12000,
    }).valid,
    false
  );
});

test("Readiness enforces live validation recovery, unmapped/partial acknowledgements, non-blocking export warnings & safe idempotency keys", () => {
  const draft = normalizeImportedDraftForReview({
    title: "Test Import",
    summary: "Built clean backend systems שלום",
    experience: [
      {
        id: "exp_1",
        organization: "Acme",
        role: "Engineer",
        bullets: ["X".repeat(RESUME_LIMITS.experience.bullet + 20)],
      },
    ],
  });

  const diagnostics = {
    extractionStatus: "partial",
    unmappedBlocks: [{ id: "blk_9", page: 2, text: "Volunteered at coding club" }],
  };

  // Initial state blocked by: bullet > 500 chars, unacknowledged partial extraction, unresolved unmapped block
  const initial = evaluateImportReadiness({
    reviewedDraft: draft,
    diagnostics,
    blockStates: {},
    partialAcknowledged: false,
    unmappedAcknowledged: false,
  });
  assert.equal(initial.canCreate, false);
  assert.equal(initial.validation.valid, false);
  assert.ok(initial.exportWarnings.some((w) => w.char === "ש"));

  // Fix bullet length -> validation clears LIVE, still waits for acknowledgements
  const fixedDraft = structuredClone(draft);
  fixedDraft.experience[0].bullets[0] = "Built modular REST APIs with automated tests.";

  const assigned = assignUnmappedBlockToDraft(
    fixedDraft,
    diagnostics.unmappedBlocks[0].text,
    "achievements"
  );
  assert.equal(assigned.achievements.length, 1);

  const afterAssignAndAck = evaluateImportReadiness({
    reviewedDraft: assigned,
    diagnostics,
    blockStates: { blk_9: "assigned" },
    partialAcknowledged: true,
    unmappedAcknowledged: false,
  });
  assert.equal(afterAssignAndAck.validation.valid, true);
  // Export script warning does NOT block saving valid UTF-8 text in MongoDB!
  assert.ok(afterAssignAndAck.exportWarnings.length > 0);
  assert.equal(afterAssignAndAck.canCreate, true);

  // Explicitly discarding unmapped block instead of assigning also satisfies unmapped gate
  const afterDiscard = evaluateImportReadiness({
    reviewedDraft: fixedDraft,
    diagnostics,
    blockStates: { blk_9: "discarded" },
    partialAcknowledged: true,
    unmappedAcknowledged: false,
  });
  assert.equal(afterDiscard.canCreate, true);

  // Idempotency key reused on exact payload retry, refreshed when edited!
  const firstKey = resolveImportIdempotencyKey(afterAssignAndAck.payload, null);
  const retryKey = resolveImportIdempotencyKey(afterAssignAndAck.payload, firstKey);
  assert.equal(retryKey.reused, true);
  assert.equal(retryKey.key, firstKey.key);

  const editedPayload = { ...afterAssignAndAck.payload, title: "Updated Imported Title" };
  const nextKey = resolveImportIdempotencyKey(editedPayload, firstKey);
  assert.equal(nextKey.reused, false);
  assert.notEqual(nextKey.key, firstKey.key);
  assert.ok(buildImportExportWarnings(assigned).length > 0);
});
