import { useEffect, useRef } from "react";
import {
  AlertTriangle,
  Check,
  HelpCircle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  AI_IMPROVE_ACTIONS,
  BUILDER_AI_FIELDS,
  formatSharedContextPreview,
  validateAiSuggestionForTarget,
} from "../../lib/resumeAiImprove";

function AiImproveModal({
  open,
  target,
  targetStatus,
  originalSnapshot,
  selectedAction,
  includeContext,
  optionalContextSnippet,
  loading,
  error,
  suggestion,
  onSelectAction,
  onToggleIncludeContext,
  onGenerate,
  onApply,
  onClose,
}) {
  const generateBtnRef = useRef(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      generateBtnRef.current?.focus();
    }
    wasOpenRef.current = open;
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || !target) return null;

  const fieldMeta = BUILDER_AI_FIELDS[target.fieldType] || {
    label: "Selected Text",
    maxLength: 500,
  };

  const targetExists = Boolean(targetStatus?.exists);
  const liveText = targetExists ? targetStatus.currentText : "";
  const isStale =
    Boolean(suggestion) &&
    targetExists &&
    liveText !== originalSnapshot;

  const validation = suggestion
    ? validateAiSuggestionForTarget(suggestion, target)
    : { valid: false };

  const canApply =
    Boolean(suggestion) &&
    !loading &&
    targetExists &&
    !isStale &&
    validation.valid;

  const contextLines = formatSharedContextPreview(optionalContextSnippet);
  const hasOptionalContext = contextLines.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-xs sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-improve-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
      >
        {/* Pinned Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles size={16} className="shrink-0 text-[var(--accent)]" />
              <h2 id="ai-improve-modal-title" className="text-base font-semibold">
                Improve with AI
              </h2>
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {fieldMeta.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Selected-text rewriting with factual grounding · Never edits your draft without confirmation.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI improvement modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <X size={18} />
          </button>
        </div>

        {/* Internally Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!targetExists && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] px-3.5 py-3 text-xs text-[var(--error)]"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>
                The target entry or bullet was deleted or modified structurally in your draft. Close this dialog before continuing.
              </span>
            </div>
          )}

          {/* Action Selector */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
              Improvement Action
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {AI_IMPROVE_ACTIONS.map((act) => {
                const active = selectedAction === act.key;
                return (
                  <button
                    key={act.key}
                    type="button"
                    aria-pressed={active}
                    disabled={loading}
                    onClick={() => onSelectAction(act.key)}
                    title={act.description}
                    className={`rounded-xl border px-2.5 py-2 text-center text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50 ${
                      active
                        ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                        : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {act.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Privacy & Optional Bounded Context Opt-In */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <ShieldCheck size={14} className="text-[var(--accent)]" />
              <span>Context & Privacy Control</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
              By default, only the selected text below is sent. Full resume text, contact details, unrelated entries, and hidden sections are never included.
            </p>

            {hasOptionalContext && (
              <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5">
                <label className="inline-flex cursor-pointer items-start gap-2 text-xs text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={Boolean(includeContext)}
                    disabled={loading}
                    onChange={(e) => onToggleIncludeContext(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                  />
                  <span>
                    Include bounded context from this entry only (may contain user-entered metadata)
                  </span>
                </label>

                {includeContext && (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                    <p className="font-medium text-[var(--text-primary)]">
                      Will share alongside selected text:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {contextLines.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Original Text */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
                Original Text
              </span>
              <span className="text-[var(--text-muted)]">
                {(suggestion ? originalSnapshot : liveText).length} / {fieldMeta.maxLength} chars
              </span>
            </div>
            <div className="whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-sm leading-relaxed text-[var(--text-primary)]">
              {suggestion ? originalSnapshot : liveText}
            </div>
          </div>

          {/* Loading State */}
          {loading && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-xs text-[var(--text-secondary)]"
            >
              <Loader2 size={15} className="animate-spin text-[var(--accent)]" />
              <span>Requesting grounded suggestion from AI provider...</span>
            </div>
          )}

          {/* Error State */}
          {!loading && error && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3.5 text-xs text-[var(--error)]"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
              {targetExists && (
                <button
                  type="button"
                  onClick={() => onGenerate(selectedAction)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-[var(--surface)] px-3 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <RefreshCw size={12} />
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Stale Notice */}
          {!loading && isStale && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning)]"
            >
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>
                You edited this field after this suggestion was generated. Click <strong>Regenerate</strong> to review against your latest text.
              </span>
            </div>
          )}

          {/* Suggested Output */}
          {!loading && suggestion && (
            <div className="space-y-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold tracking-wide text-[var(--text-primary)] uppercase">
                    Suggested Text
                  </span>
                  <span className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    AI: {suggestion.provider}
                  </span>
                </div>
                <span
                  className={`font-medium ${
                    validation.exceedsMaxLength ? "text-[var(--error)]" : "text-[var(--text-muted)]"
                  }`}
                >
                  {suggestion.improved.length} / {fieldMeta.maxLength} chars
                </span>
              </div>

              <div className="whitespace-pre-wrap rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm leading-relaxed text-[var(--text-primary)]">
                {suggestion.improved}
              </div>

              {!validation.valid && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning)]"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                    <span>{validation.reason}</span>
                  </div>
                  {validation.exceedsMaxLength && selectedAction !== "make_concise" && (
                    <button
                      type="button"
                      onClick={() => {
                        onSelectAction("make_concise");
                        onGenerate("make_concise");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[var(--surface)] px-3 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <RefreshCw size={12} />
                      Regenerate as Concise
                    </button>
                  )}
                </div>
              )}

              {Array.isArray(suggestion.groundingWarnings) &&
                suggestion.groundingWarnings.length > 0 && (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5 text-[11px] text-[var(--text-secondary)]">
                    <p className="font-semibold text-[var(--text-primary)]">
                      Grounding Notices:
                    </p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {suggestion.groundingWarnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

              {Array.isArray(suggestion.changes) && suggestion.changes.length > 0 && (
                <div className="text-xs text-[var(--text-secondary)]">
                  <p className="font-semibold text-[var(--text-primary)]">What Changed:</p>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {suggestion.changes.map((ch, idx) => (
                      <li key={idx}>{ch}</li>
                    ))}
                  </ul>
                </div>
              )}

              {Array.isArray(suggestion.followUpQuestions) &&
                suggestion.followUpQuestions.length > 0 && (
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--text-secondary)]">
                    <div className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                      <HelpCircle size={13} className="text-[var(--accent)]" />
                      <span>Optional details you could add yourself:</span>
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px]">
                      {suggestion.followUpQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

              <p className="text-[11px] text-[var(--text-muted)]">
                Review carefully before applying. Automated checks verify facts and units against your original text cleanly, though subtle wording nuance still requires your sign-off.
              </p>
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            Keep Original
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              ref={generateBtnRef}
              type="button"
              disabled={loading || !targetExists || !liveText.trim()}
              onClick={() => onGenerate(selectedAction)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              {suggestion ? "Regenerate" : "Generate Suggestion"}
            </button>

            {suggestion && (
              <button
                type="button"
                disabled={!canApply}
                onClick={onApply}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Check size={14} />
                Apply Suggestion
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default AiImproveModal;
