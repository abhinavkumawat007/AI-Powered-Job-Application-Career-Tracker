import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Columns2,
  Copy,
  CopyPlus,
  Download,
  Eye,
  FilePenLine,
  FileSearch,
  Loader2,
  Palette,
  PauseCircle,
  RefreshCw,
  Save,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import { deriveSaveStatusDisplay } from "../../lib/resumeAutosave";
import { RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

const TONE_CLASS_MAP = {
  success: "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]",
  warning: "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]",
  error: "border-red-500/30 bg-[var(--error-soft)] text-[var(--error)]",
  neutral: "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
};

function ResumeEditorToolbar({
  title,
  revision,
  dirty,
  saving,
  conflict,
  uncertainSave,
  remoteDeleted,
  isOffline,
  autosaveEnabled,
  lastSavedAt,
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
  duplicating,
  exportingPdf,
  pdfFeedback,
  actionFeedback,
  onChangeViewMode,
  onTitleChange,
  onToggleAutosave,
  onSave,
  onDuplicate,
  onRecoverDeletedAsNew,
  onOpenDuplicateCopy,
  onDismissActionFeedback,
  onDownloadPdf,
  onDismissPdfFeedback,
  onBackToList,
  onOpenSectionManager,
  onToggleDesignDrawer,
  onToggleAnalysisDrawer,
  onCheckServerRevision,
  onOpenConflictModal,
}) {
  const statusInfo = deriveSaveStatusDisplay({
    saving,
    conflict,
    remoteDeleted,
    uncertainSave,
    isOffline,
    dirty,
    autosaveEnabled,
    validationErrorCount,
    saveError,
    lastSavedAt,
  });

  // Only emit polite screen-reader updates when state transitions meaningfully (never per keystroke)
  const [announcedText, setAnnouncedText] = useState("");
  const lastAnnounceKeyRef = useRef("");
  useEffect(() => {
    if (!statusInfo.announceText) return;
    if (statusInfo.announceKey !== lastAnnounceKeyRef.current) {
      lastAnnounceKeyRef.current = statusInfo.announceKey;
      setAnnouncedText(statusInfo.announceText);
    }
  }, [statusInfo.announceKey, statusInfo.announceText]);

  const badgeClass = TONE_CLASS_MAP[statusInfo.tone] || TONE_CLASS_MAP.neutral;

  let badgeIcon = null;
  if (statusInfo.code === "saving") {
    badgeIcon = <Loader2 size={13} className="animate-spin" />;
  } else if (statusInfo.code === "saved") {
    badgeIcon = <CheckCircle2 size={13} />;
  } else if (statusInfo.code === "offline") {
    badgeIcon = <WifiOff size={13} />;
  } else if (statusInfo.code === "autosave_paused") {
    badgeIcon = <PauseCircle size={13} />;
  } else if (
    statusInfo.code === "revision_conflict" ||
    statusInfo.code === "save_failed" ||
    statusInfo.code === "uncertain"
  ) {
    badgeIcon = <AlertTriangle size={13} />;
  }

  const statusBadge =
    statusInfo.code === "revision_conflict" ? (
      <button
        type="button"
        onClick={onOpenConflictModal}
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${badgeClass}`}
      >
        {badgeIcon}
        {statusInfo.badgeText}
      </button>
    ) : (
      <span
        data-testid="save-status-badge"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${badgeClass}`}
      >
        {badgeIcon}
        {statusInfo.badgeText}
      </span>
    );

  return (
    <div className="space-y-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-sm)] sm:p-4">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcedText}
      </div>

      {/* Row 1: Drafts back + Title + Subtle revision + Autosave toggle + Save button */}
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
          className="hidden shrink-0 text-[11px] font-medium text-[var(--text-muted)] md:inline"
        >
          v{revision}
        </span>

        {typeof onToggleAutosave === "function" && (
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(autosaveEnabled)}
            onClick={() => onToggleAutosave(!autosaveEnabled)}
            title={
              autosaveEnabled
                ? "Autosave is On (saves after 1.5s pause)"
                : "Autosave is Off (use Save button manually)"
            }
            className={`hidden shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] sm:inline-flex ${
              autosaveEnabled
                ? "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]"
                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                autosaveEnabled ? "bg-emerald-500" : "bg-[var(--text-muted)]"
              }`}
            />
            <span>Autosave: {autosaveEnabled ? "On" : "Off"}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSave}
          disabled={saving || Boolean(remoteDeleted)}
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

      {/* Row 2: View mode switch, Save status + mobile autosave/rev, Sections, Design, Analyze, Duplicate & PDF */}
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

          {statusInfo.lastSavedLabel && (
            <span className="hidden text-[11px] text-[var(--text-muted)] lg:inline">
              {statusInfo.lastSavedLabel}
            </span>
          )}

          {typeof onToggleAutosave === "function" && (
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(autosaveEnabled)}
              onClick={() => onToggleAutosave(!autosaveEnabled)}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] sm:hidden"
            >
              Auto: {autosaveEnabled ? "On" : "Off"}
            </button>
          )}

          <span className="text-[11px] text-[var(--text-muted)] md:hidden">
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

          {typeof onDuplicate === "function" && (
            <button
              type="button"
              onClick={onDuplicate}
              disabled={Boolean(duplicating) || saving || Boolean(remoteDeleted)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {duplicating ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Copy size={14} />
              )}
              Duplicate
            </button>
          )}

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

      {actionFeedback && (
        <div
          role={actionFeedback.type === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
            actionFeedback.type === "error"
              ? "border-red-500/25 bg-[var(--error-soft)] text-[var(--error)]"
              : "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]"
          }`}
        >
          <span>{actionFeedback.message}</span>
          <div className="flex items-center gap-2">
            {actionFeedback.openResumeId && typeof onOpenDuplicateCopy === "function" && (
              <button
                type="button"
                onClick={() => onOpenDuplicateCopy(actionFeedback.openResumeId)}
                className="rounded-lg border border-current/30 px-2.5 py-1 text-xs font-medium hover:opacity-85"
              >
                Open Copy
              </button>
            )}
            {typeof onDismissActionFeedback === "function" && (
              <button
                type="button"
                onClick={onDismissActionFeedback}
                aria-label="Dismiss status message"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-75 hover:opacity-100"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {(saveError || uncertainSave || remoteDeleted) && (
        <div
          role="alert"
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
            uncertainSave
              ? "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]"
              : "border-red-500/25 bg-[var(--error-soft)] text-[var(--error)]"
          }`}
        >
          <span>{saveError}</span>
          <div className="flex flex-wrap items-center gap-2">
            {uncertainSave && (
              <button
                type="button"
                onClick={onCheckServerRevision}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 px-3 py-1 text-xs font-medium hover:bg-amber-500/10"
              >
                <RefreshCw size={13} />
                Check Server Status
              </button>
            )}
            {remoteDeleted && typeof onRecoverDeletedAsNew === "function" && (
              <button
                type="button"
                onClick={onRecoverDeletedAsNew}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-1 text-xs font-medium hover:bg-red-500/10"
              >
                <CopyPlus size={13} />
                Save Local Draft as New Resume
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default ResumeEditorToolbar;
