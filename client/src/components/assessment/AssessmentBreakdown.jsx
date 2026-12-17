import StatusBadge from "./StatusBadge";

function AssessmentBreakdown({ items = [], title = "Category Breakdown" }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className="mt-5">
      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        {title}
      </h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((cat) => {
          const isNotApplicable = cat.applicableWeight === 0;
          const isUnverifiedOnly =
            cat.applicableWeight > 0 && cat.assessableWeight === 0;
          const hasScore = typeof cat.normalizedScore === "number";

          return (
            <div
              key={cat.category}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="min-w-0 font-medium text-[var(--text-primary)]">
                  {cat.label}
                </span>

                {isNotApplicable ? (
                  <StatusBadge status="Not applicable" />
                ) : isUnverifiedOnly ? (
                  <StatusBadge status="Unverified" />
                ) : (
                  <span className="shrink-0 font-semibold text-[var(--text-primary)]">
                    {cat.earnedPoints}/{cat.assessableWeight} pts
                    {hasScore ? ` (${cat.normalizedScore}%)` : ""}
                  </span>
                )}
              </div>

              {hasScore && (
                <div
                  role="progressbar"
                  aria-label={`${cat.label} category score`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={cat.normalizedScore}
                  className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-[var(--border)]"
                >
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-500 motion-reduce:transition-none"
                    style={{ width: `${cat.normalizedScore}%` }}
                  />
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span>Max weight: {cat.maxWeight}</span>
                {cat.applicableWeight > 0 && cat.coverage !== null && (
                  <span>Assessed: {cat.coverage}%</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default AssessmentBreakdown;
