import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Columns2,
  Eye,
  FilePenLine,
  Loader2,
  RefreshCw,
  Save,
  SlidersHorizontal,
} from "lucide-react";
import { RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function ResumeEditorToolbar({
  title,
  revision,
  dirty,
  saving,
  conflict,
  uncertainSave,
  validationErrorCount,
  saveError,
  titleError,
  viewMode,
  canSplit,
  onChangeViewMode,
  onTitleChange,
  onSave,
  onBackToList,
  onOpenSectionManager,
  onCheckServerRevision,
  onOpenConflictModal,
}) {
  let statusBadge;
  if (saving) {
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
        <Loader2 size={13} className="animate-spin" />
        Saving...
      </span>
    );
  } else if (conflict) {
    statusBadge = (
      <button
        type="button"
        onClick={onOpenConflictModal}
        className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-[var(--error-soft)] px-3 py-1 text-xs font-medium text-[var(--error)]"
      >
        <AlertTriangle size={13} />
        Revision conflict (Rev {conflict.currentRevision})
      </button>
    );
  } else if (validationErrorCount > 0) {
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-[var(--error-soft)] px-3 py-1 text-xs font-medium text-[var(--error)]">
        <AlertTriangle size={13} />
        {validationErrorCount} validation issue{validationErrorCount > 1 ? "s" : ""}
      </span>
    );
  } else if (uncertainSave) {
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-1 text-xs font-medium text-[var(--warning)]">
        <AlertTriangle size={13} />
        Save status unconfirmed
      </span>
    );
  } else if (dirty) {
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-1 text-xs font-medium text-[var(--warning)]">
        Unsaved changes
      </span>
    );
  } else {
    statusBadge = (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-[var(--success-soft)] px-3 py-1 text-xs font-medium text-[var(--success)]">
        <CheckCircle2 size={13} />
        Saved
      </span>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <button
            type="button"
            onClick={onBackToList}
            aria-label="Back to saved resumes"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <ArrowLeft size={15} />
            <span className="hidden sm:inline">Drafts</span>
          </button>

          <div className="min-w-0 flex-1">
            <label htmlFor="resume-title-input" className="sr-only">
              Resume title
            </label>
            <input
              id="resume-title-input"
              type="text"
              value={title}
              maxLength={RESUME_LIMITS.title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Untitled Resume"
              className="w-full rounded-xl border border-transparent bg-transparent px-2.5 py-1.5 text-lg font-semibold tracking-tight text-[var(--text-primary)] transition hover:border-[var(--border)] focus:border-[var(--border-strong)] focus:bg-[var(--surface-subtle)] focus:outline-none"
            />
            {titleError && (
              <p className="mt-1 px-2.5 text-xs text-[var(--error)]">
                {titleError}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Workspace view mode"
            className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "editor"}
              onClick={() => onChangeViewMode("editor")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                viewMode === "editor"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <FilePenLine size={13} />
              Editor
            </button>

            {canSplit && (
              <button
                type="button"
                aria-pressed={viewMode === "split"}
                onClick={() => onChangeViewMode("split")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  viewMode === "split"
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Columns2 size={13} />
                Split
              </button>
            )}

            <button
              type="button"
              aria-pressed={viewMode === "preview"}
              onClick={() => onChangeViewMode("preview")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                viewMode === "preview"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Eye size={13} />
              Preview
            </button>
          </div>

          {statusBadge}

          <span className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
            Rev {revision}
          </span>

          <button
            type="button"
            onClick={onOpenSectionManager}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <SlidersHorizontal size={15} />
            Manage Sections
          </button>

          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? (
              <Loader2 size={15} className="animate-spin" />
            ) : (
              <Save size={15} />
            )}
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {(saveError || uncertainSave) && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
            uncertainSave
              ? "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]"
              : "border-red-500/25 bg-[var(--error-soft)] text-[var(--error)]"
          }`}
        >
          <span>{saveError}</span>
          {uncertainSave && (
            <button
              type="button"
              onClick={onCheckServerRevision}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 px-3 py-1 text-xs font-medium hover:bg-amber-500/10"
            >
              <RefreshCw size={13} />
              Check Server Revision
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default ResumeEditorToolbar;
