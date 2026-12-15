import { FilePenLine, ArrowRight } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { FIXED_RESUME_TEMPLATE_META } from "../lib/resumeTemplateSchema";

function ResumeBuilder() {
  const navigate = useNavigate();

  return (
    <div className="space-y-8">
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <FilePenLine size={19} />
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Resume Studio</p>
            <h1 className="text-2xl font-semibold tracking-tight">
              ATS Resume Builder
            </h1>
          </div>
        </div>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Dedicated single-template ATS resume builder scheduled for an upcoming
          phase. Route and schema architecture are prepared; interactive editing
          and text-selectable PDF export are not yet enabled.
        </p>
      </div>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-5">
          <div>
            <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-medium text-[var(--accent)]">
              Planned Feature · Phase 2+
            </span>
            <h2 className="mt-3 text-lg font-semibold">
              {FIXED_RESUME_TEMPLATE_META.name}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Built around one standardized, recruiter-ready single-column
              structure with monochrome typography and text-selectable PDF
              output.
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FIXED_RESUME_TEMPLATE_META.sections.map((sectionKey, index) => (
            <div
              key={sectionKey}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
            >
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                Section {index + 1}
              </p>
              <p className="mt-1 text-sm font-medium capitalize">
                {sectionKey.replace(/([A-Z])/g, " $1").trim()}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate("/resume-analyzer")}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
          >
            Go to Resume Analyzer
            <ArrowRight size={15} />
          </button>

          <button
            type="button"
            onClick={() => navigate("/job-matcher")}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
          >
            Go to Job Matcher
          </button>
        </div>
      </section>
    </div>
  );
}

export default ResumeBuilder;
