import { RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function SummaryEditor({ sectionTitle, summary, error, isHidden, onChange }) {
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
        {isHidden && (
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
            Section hidden from export (content preserved)
          </span>
        )}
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
