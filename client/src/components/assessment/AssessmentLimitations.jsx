import { useId, useState } from "react";
import { ChevronDown, ChevronUp, Info } from "lucide-react";
import { getCriterionLabel } from "../../lib/assessmentAdapters";

function AssessmentLimitations({
  unverifiedItems = [],
  inapplicableItems = [],
  limitations = [],
  informationalWarnings = [],
  recommendations = [],
  coverageNote = "",
  title = "Limitations, Unverified Properties & Recommendations",
  defaultExpanded = false,
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = useId();

  const totalCount =
    unverifiedItems.length +
    inapplicableItems.length +
    limitations.length +
    informationalWarnings.length +
    recommendations.length;

  if (totalCount === 0 && !coverageNote) return null;

  return (
    <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-controls={panelId}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
      >
        <span className="flex items-center gap-2">
          <Info size={14} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
          <span>{title}</span>
        </span>
        {expanded ? (
          <ChevronUp size={16} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
        ) : (
          <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-[var(--text-muted)]" />
        )}
      </button>

      {expanded && (
        <div
          id={panelId}
          className="space-y-4 border-t border-[var(--border)] p-4 text-xs leading-5"
        >
          {coverageNote && (
            <p className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-[var(--text-muted)]">
              {coverageNote}
            </p>
          )}

          {unverifiedItems.length > 0 && (
            <div>
              <h4 className="font-semibold text-[var(--text-primary)]">
                Unverified Criteria (No Automatic Credit)
              </h4>
              <ul className="mt-1.5 space-y-1 text-[var(--text-secondary)]">
                {unverifiedItems.map((item, idx) => (
                  <li key={idx} className="break-words">
                    •{" "}
                    {typeof item === "string"
                      ? item
                      : `${getCriterionLabel(item.id, item.label || "Criterion")}: ${item.reason || item.label}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {inapplicableItems.length > 0 && (
            <div>
              <h4 className="font-semibold text-[var(--text-primary)]">
                Not Applicable Criteria (Excluded from Denominator)
              </h4>
              <ul className="mt-1.5 space-y-1 text-[var(--text-secondary)]">
                {inapplicableItems.map((item, idx) => (
                  <li key={idx} className="break-words">
                    •{" "}
                    {typeof item === "string"
                      ? item
                      : `${getCriterionLabel(item.id, item.label || "Item")} (${item.maxWeight ?? 0} pts): ${item.reason}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {limitations.length > 0 && (
            <div>
              <h4 className="font-semibold text-[var(--text-primary)]">
                Assessment Disclosures &amp; Limitations
              </h4>
              <ul className="mt-1.5 space-y-1 text-[var(--text-muted)]">
                {limitations.map((item, idx) => (
                  <li key={idx} className="break-words">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {informationalWarnings.length > 0 && (
            <div>
              <h4 className="font-semibold text-[var(--warning)]">
                Informational Warnings (Non-Penalizing)
              </h4>
              <ul className="mt-1.5 space-y-1 text-[var(--text-secondary)]">
                {informationalWarnings.map((item, idx) => (
                  <li key={idx} className="break-words">
                    • {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {recommendations.length > 0 && (
            <div>
              <h4 className="font-semibold text-[var(--text-primary)]">
                Actionable Deterministic Improvements
              </h4>
              <ul className="mt-1.5 space-y-1.5 text-[var(--text-secondary)]">
                {recommendations.map((rec, idx) => (
                  <li key={idx} className="break-words">
                    • {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default AssessmentLimitations;
