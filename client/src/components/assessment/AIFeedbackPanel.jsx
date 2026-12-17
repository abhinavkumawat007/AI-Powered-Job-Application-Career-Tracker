import { useState } from "react";
import { AlertCircle, Check, Copy, RotateCcw, Sparkles } from "lucide-react";
import { copyTextToClipboard } from "../../lib/clipboard";

function AIFeedbackPanel({
  title = "AI Advisory Commentary",
  subtitle = "Qualitative suggestions only — deterministic scores and eligibility remain independent.",
  loading = false,
  error = "",
  feedback = null,
  onRetry = null,
  sections = [],
}) {
  const [copiedKey, setCopiedKey] = useState("");
  const [copyStatus, setCopyStatus] = useState({ ok: true, message: "" });

  const handleCopy = async (key, text) => {
    const res = await copyTextToClipboard(text);
    setCopiedKey(res.ok ? key : "");
    setCopyStatus(res);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? "" : prev));
      setCopyStatus({ ok: true, message: "" });
    }, 2200);
  };

  if (!loading && !error && !feedback) return null;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Sparkles size={17} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {feedback && !loading && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)]">
              {feedback.isFallback
                ? "Deterministic Fallback"
                : `AI Provider: ${feedback.provider}`}
            </span>
          )}
          {onRetry && !loading && (error || feedback?.isFallback) && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
            >
              <RotateCcw size={13} aria-hidden="true" />
              Retry AI Feedback
            </button>
          )}
        </div>
      </div>

      {/* Accessible live region + visible error state on clipboard failure */}
      <div aria-live="polite" className="sr-only">
        {copyStatus.message}
      </div>
      {copyStatus.message && !copyStatus.ok && (
        <p className="mt-2 text-xs text-[var(--error)]">{copyStatus.message}</p>
      )}

      {loading && (
        <div className="mt-5 space-y-3" aria-busy="true" aria-label="Loading AI commentary">
          <div className="h-3.5 w-full animate-pulse motion-reduce:animate-none rounded bg-[var(--border)]" />
          <div className="h-3.5 w-5/6 animate-pulse motion-reduce:animate-none rounded bg-[var(--border)]" />
          <div className="h-3.5 w-2/3 animate-pulse motion-reduce:animate-none rounded bg-[var(--border)]" />
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/25 bg-[var(--error-soft)] p-4 text-sm text-[var(--error)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle size={17} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {!loading && feedback && (
        <div className="mt-5 space-y-5">
          {feedback.isFallback && (
            <p className="rounded-xl border border-amber-500/25 bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--warning)]">
              Cloud AI commentary was unavailable, so bounded deterministic guidance is shown below.
            </p>
          )}

          {feedback.summary && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Summary
                </h3>
                <button
                  type="button"
                  onClick={() => handleCopy("summary", feedback.summary)}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  {copiedKey === "summary" ? (
                    <>
                      <Check size={12} aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy size={12} aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 break-words text-sm leading-6 text-[var(--text-secondary)]">
                {feedback.summary}
              </p>
            </div>
          )}

          {sections.length > 0 && (
            <div className="grid gap-4 md:grid-cols-2">
              {sections.map((sec) => {
                const items = sec.items || [];
                const secText = items.join("\n• ");
                return (
                  <div
                    key={sec.key}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        {sec.title}
                      </h3>
                      {items.length > 0 && sec.allowCopy && (
                        <button
                          type="button"
                          onClick={() => handleCopy(sec.key, `• ${secText}`)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                        >
                          {copiedKey === sec.key ? (
                            <>
                              <Check size={12} aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy size={12} aria-hidden="true" />
                              <span>Copy all</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {items.length > 0 ? (
                      <ul className="mt-3 space-y-2 text-sm leading-6 text-[var(--text-secondary)]">
                        {items.map((item, idx) => (
                          <li key={idx} className="break-words">
                            • {item}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-xs text-[var(--text-muted)]">
                        {sec.emptyText || "None reported."}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default AIFeedbackPanel;
