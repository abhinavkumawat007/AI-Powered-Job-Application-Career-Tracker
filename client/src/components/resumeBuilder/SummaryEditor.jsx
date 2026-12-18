import { Sparkles } from "lucide-react";
import { RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function SummaryEditor({ sectionTitle, summary, error, isHidden, onChange, onImprove }) {
  const value = typeof summary === "string" ? summary : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {sectionTitle || "Professional Summary"}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Concise plain-text overview of your core stack, domain focus, and goals.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isHidden && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
              Section hidden from export (content preserved)
            </span>
          )}
          {typeof onImprove === "function" && (
            <button
              type="button"
              onClick={onImprove}
              disabled={!value.trim()}
              title={value.trim() ? "Improve summary wording with AI" : "Enter summary text first"}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles size={13} className="text-[var(--accent)]" />
              Improve with AI
            </button>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="resume-summary-textarea" className="sr-only">
          Professional Summary
        </label>
        <textarea
          id="resume-summary-textarea"
          rows={6}
          value={value}
          maxLength={RESUME_LIMITS.summary}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Write a concise, factual summary of your skills, academic background, or engineering experience..."
          className={`w-full resize-y rounded-xl border bg-[var(--surface-subtle)] px-4 py-3 text-sm leading-6 text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] ${
            error ? "border-red-500/60" : "border-[var(--border)]"
          }`}
        />
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--error)]">{error || ""}</span>
          <span className="text-[var(--text-muted)]">
            {value.length} / {RESUME_LIMITS.summary} characters
          </span>
        </div>
      </div>
    </div>
  );
}

export default SummaryEditor;
