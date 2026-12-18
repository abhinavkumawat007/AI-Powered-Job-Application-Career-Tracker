import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";

export function UnsavedChangesDialog({
  open,
  saving,
  errorMessage,
  onStay,
  onDiscard,
  onSaveAndContinue,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !saving) onStay();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, saving, onStay]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => !saving && onStay()}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle size={18} className="text-[var(--warning)]" />
            <h2 id="unsaved-dialog-title" className="text-base font-semibold">
              Unsaved changes
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onStay}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-sm text-[var(--text-secondary)]">
          <p>
            You have unsaved resume edits. Choose whether to save your changes
            first, discard them, or stay in the editor.
          </p>
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/25 bg-[var(--error-soft)] px-3.5 py-2.5 text-xs text-[var(--error)]"
            >
              {errorMessage}
            </div>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[var(--border)] px-5 py-4">
          <button
            type="button"
            disabled={saving}
            onClick={onStay}
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            Stay in Editor
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscard}
            className="rounded-xl border border-red-500/30 bg-[var(--error-soft)] px-4 py-2 text-sm font-medium text-[var(--error)] hover:opacity-90"
          >
            Discard Changes
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSaveAndContinue}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-sm font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] disabled:opacity-60"
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Save & Continue
          </button>
        </div>
      </div>
    </div>
  );
}

export function RevisionConflictModal({
  conflict,
  localRevision,
  reloading,
  onKeepLocalDraft,
  onConfirmReloadServer,
}) {
  const [confirmedRevision, setConfirmedRevision] = useState(null);
  const confirmDiscard =
    Boolean(conflict) && confirmedRevision === conflict.currentRevision;

  useEffect(() => {
    if (!conflict) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !reloading) onKeepLocalDraft();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [conflict, reloading, onKeepLocalDraft]);

  if (!conflict) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="revision-conflict-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => !reloading && onKeepLocalDraft()}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <AlertTriangle size={18} className="text-[var(--error)]" />
            <h2 id="revision-conflict-title" className="text-base font-semibold">
              Revision conflict detected (HTTP 409)
            </h2>
          </div>
          <button
            type="button"
            disabled={reloading}
            onClick={onKeepLocalDraft}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-sm text-[var(--text-secondary)]">
          <p>
            Your draft was edited from revision <strong>Rev {localRevision}</strong>,
            but the server already holds <strong>Rev {conflict.currentRevision}</strong>{" "}
            from another session or tab.
          </p>
          <p>
            To prevent silently overwriting newer edits, your local changes remain
            preserved in this editor. You can keep working locally (e.g. to copy
            important text) or explicitly discard local edits and reload the latest
            server version.
          </p>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={confirmDiscard}
              onChange={(e) =>
                setConfirmedRevision(
                  e.target.checked ? conflict.currentRevision : null
                )
              }
              className="mt-0.5 h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
            />
            <span>
              I confirm that reloading will discard my unsaved local edits from Rev{" "}
              {localRevision}.
            </span>
          </label>
        </div>

        <div className="flex shrink-0 flex-wrap justify-end gap-2.5 border-t border-[var(--border)] px-5 py-4">
          <button
            type="button"
            disabled={reloading}
            onClick={onKeepLocalDraft}
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Keep Local Draft
          </button>
          <button
            type="button"
            disabled={!confirmDiscard || reloading}
            onClick={onConfirmReloadServer}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] px-4 py-2 text-sm font-medium text-[var(--error)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {reloading && <Loader2 size={14} className="animate-spin" />}
            Discard Local & Reload Server Version
          </button>
        </div>
      </div>
    </div>
  );
}

export function ConfirmDeleteModal({
  target,
  busy,
  onCancel,
  onConfirm,
}) {
  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [target, busy, onCancel]);

  if (!target) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4">
          <h2 id="confirm-delete-title" className="text-base font-semibold">
            {target.title || "Confirm removal"}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 text-sm text-[var(--text-secondary)]">
          {target.message}
        </div>

        <div className="flex shrink-0 justify-end gap-2.5 border-t border-[var(--border)] px-5 py-4">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] px-4 py-2 text-sm font-medium text-[var(--error)] hover:opacity-90 disabled:opacity-60"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}
