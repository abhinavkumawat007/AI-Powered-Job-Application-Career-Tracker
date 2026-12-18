import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Columns2,
  Download,
  Eye,
  FilePenLine,
  FileSearch,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  SlidersHorizontal,
  X,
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
  designDrawerOpen,
  designButtonRef,
  analysisDrawerOpen,
  analyzeButtonRef,
  hasAssessment,
  assessmentOutdated,
  exportingPdf,
  pdfFeedback,
  onChangeViewMode,
  onTitleChange,
  onSave,
  onDownloadPdf,
  onDismissPdfFeedback,
  onBackToList,
  onOpenSectionManager,
  onToggleDesignDrawer,
  onToggleAnalysisDrawer,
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
    <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-sm)] sm:p-4">
      {/* Row 1: Drafts back + Title + Subtle revision + Pinned Save button */}
      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          onClick={onBackToList}
          aria-label="Back to saved resumes"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:px-3"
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
            className="w-full rounded-xl border border-transparent bg-transparent px-2 py-1 text-base font-semibold tracking-tight text-[var(--text-primary)] transition hover:border-[var(--border)] focus:border-[var(--border-strong)] focus:bg-[var(--surface-subtle)] focus:outline-none sm:px-2.5 sm:py-1.5 sm:text-lg"
          />
          {titleError && (
            <p className="mt-0.5 px-2 text-xs text-[var(--error)]">
              {titleError}
            </p>
          )}
        </div>

        <span
          title={`Current server revision: ${revision}`}
          className="hidden shrink-0 text-[11px] font-medium text-[var(--text-muted)] sm:inline"
        >
          v{revision}
        </span>

        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60 sm:px-4 sm:text-sm"
        >
          {saving ? (
            <Loader2 size={14} className="animate-spin" />
          ) : (
            <Save size={14} />
          )}
          {saving ? "Saving..." : "Save"}
        </button>
      </div>

      {/* Row 2: View mode switch, Save status + subtle mobile rev, Sections & Design controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Workspace view mode"
            className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "editor"}
              onClick={() => onChangeViewMode("editor")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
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

          <span className="text-[11px] text-[var(--text-muted)] sm:hidden">
            v{revision}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSectionManager}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <SlidersHorizontal size={14} />
            Sections
          </button>

          <button
            ref={designButtonRef}
            type="button"
            aria-expanded={Boolean(designDrawerOpen)}
            onClick={onToggleDesignDrawer}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              designDrawerOpen
                ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            <Palette size={14} />
            Design
          </button>

          <button
            ref={analyzeButtonRef}
            type="button"
            aria-expanded={Boolean(analysisDrawerOpen)}
            onClick={onToggleAnalysisDrawer}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              analysisDrawerOpen
                ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            <FileSearch size={14} />
            <span>Analyze</span>
            {hasAssessment && assessmentOutdated && (
              <span
                title="Resume changed since last analysis"
                className="h-2 w-2 rounded-full bg-amber-500"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onDownloadPdf}
            disabled={Boolean(exportingPdf)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exportingPdf ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            {exportingPdf ? "Generating PDF..." : "Download PDF"}
          </button>
        </div>
      </div>

      {pdfFeedback && (
        <div
          role={pdfFeedback.type === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
            pdfFeedback.type === "error"
              ? "border-red-500/25 bg-[var(--error-soft)] text-[var(--error)]"
              : "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]"
          }`}
        >
          <span>{pdfFeedback.message}</span>
          {typeof onDismissPdfFeedback === "function" && (
            <button
              type="button"
              onClick={onDismissPdfFeedback}
              aria-label="Dismiss PDF status message"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100"
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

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
