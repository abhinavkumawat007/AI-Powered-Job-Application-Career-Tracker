import { useId, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import StatusBadge from "./StatusBadge";

function CriterionEvidenceList({
  checks = [],
  title = "Criterion Evidence & Recommendations",
  defaultExpanded = false,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = useId();

  if (!Array.isArray(checks) || checks.length === 0) return null;

  return (
    <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
      >
        <span>
          {title} ({checks.length})
        </span>
        {expanded ? (
          <ChevronUp size={16} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
        ) : (
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
        )}
      </button>

      {expanded && (
        <div id={panelId} className="space-y-3 border-t border-[var(--border)] p-4">
          {checks.map((chk) => (
            <div
              key={chk.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words text-xs font-semibold text-[var(--text-primary)]">
                    {chk.label || chk.id}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {chk.status === "Not applicable"
                      ? `Excluded (${chk.maxWeight} pts weight)`
                      : chk.status === "Unverified"
                        ? `Unverified (0 credit · ${chk.maxWeight} pts excluded from assessable total)`
                        : `${chk.earnedPoints} / ${chk.maxWeight} pts`}
                  </p>
                </div>
                <StatusBadge status={chk.status} />
              </div>

              {chk.evidence && (
                <p className="mt-2 break-words text-xs leading-5 text-[var(--text-secondary)]">
                  <span className="font-medium text-[var(--text-primary)]">
                    Evidence:{" "}
                  </span>
                  {chk.evidence}
                </p>
              )}

              {chk.explanation && (
                <p className="mt-1 break-words text-xs leading-5 text-[var(--text-muted)]">
                  {chk.explanation}
                </p>
              )}

              {chk.inapplicableReason && (
                <p className="mt-1 break-words text-xs text-[var(--text-muted)]">
                  Reason: {chk.inapplicableReason}
                </p>
              )}

              {chk.recommendation && (
                <p className="mt-2 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]">
                  Tip: {chk.recommendation}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default CriterionEvidenceList;
