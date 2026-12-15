import { ArrowLeft, Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";

function ComingSoon({ title, section = "Upcoming", description }) {
  const navigate = useNavigate();

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <div className="max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center shadow-[var(--shadow-sm)]">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <Clock size={22} />
        </div>

        <p className="mt-5 text-xs font-medium tracking-wider text-[var(--text-muted)] uppercase">
          {section} · Planned
        </p>

        <h1 className="mt-2 text-2xl font-semibold text-[var(--text-primary)]">
          {title}
        </h1>

        <p className="mt-3 text-sm leading-6 text-[var(--text-secondary)]">
          {description ||
            "This workspace is scheduled for an upcoming phase and is not yet active."}
        </p>

        <button
          type="button"
          onClick={() => navigate("/dashboard")}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
        >
          <ArrowLeft size={15} />
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}

export default ComingSoon;
