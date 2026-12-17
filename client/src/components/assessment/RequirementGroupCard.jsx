import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import StatusBadge from "./StatusBadge";

const TIER_LABELS = {
  detailed_implementation: "Detailed implementation (1.0x)",
  clear_contribution: "Clear contribution (0.85x)",
  project_associated: "Substantive project stack (0.7x)",
  practical_implementation: "Practical implementation (1.0x)",
  explicit_declaration: "Explicit declaration (0.6x)",
  weak_contextual: "Weak mention (0.3x)",
  unrelated_prose: "Unrelated prose (0.0x)",
  missing: "Not found in resume evidence",
  ambiguous: "Ambiguous or contradictory",
};

function formatGroupHeading(req) {
  const names = (req.items || []).map((i) => i.skill).filter(Boolean);
  if (names.length === 0) return req.rawRequirement || req.id;
  if (req.operator === "ANY_OF" && names.length > 1) {
    return `Any 1 of: ${names.join(" OR ")}`;
  }
  if (req.operator === "MIN_COUNT" && names.length > 1) {
    return `At least ${req.minRequired} of: ${names.join(", ")}`;
  }
  return names.join(" AND ");
}

function RequirementGroupCard({ requirement }) {
  const [showSnippets, setShowSnippets] = useState(false);
  if (!requirement) return null;

  const isGroupSatisfied = requirement.status === "Matched";
  const items = requirement.items || [];
  const hasSnippets = items.some((item) => item.snippet);

  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="break-words text-sm font-semibold text-[var(--text-primary)]">
              {formatGroupHeading(requirement)}
            </p>
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
              {requirement.priority === "preferred" ? "Preferred" : "Required"}
            </span>
            {requirement.isMandatoryPrerequisite && (
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--accent)]">
                Prerequisite
              </span>
            )}
          </div>

          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {requirement.status === "Unverified"
              ? `Unverified (${requirement.maxWeight} pts excluded)`
              : `${requirement.earnedPoints} / ${requirement.maxWeight} pts`}
          </p>
        </div>

        <StatusBadge status={requirement.status} />
      </div>

      {/* Compact Alternative / Item Evidence Summary */}
      {items.length > 0 && (
        <ul className="mt-2.5 space-y-1.5">
          {items.map((item, idx) => {
            const isUnusedAlternative =
              isGroupSatisfied &&
              (requirement.operator === "ANY_OF" || requirement.operator === "MIN_COUNT") &&
              item.scoreRatio === 0;

            return (
              <li
                key={`${item.skill}-${idx}`}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-medium text-[var(--text-primary)]">
                    {item.skill}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {isUnusedAlternative
                      ? "Not needed (alternative met)"
                      : TIER_LABELS[item.evidenceTier] || item.evidenceTier}
                  </span>
                </div>

                {showSnippets && !isUnusedAlternative && item.snippet && (
                  <p className="mt-1 break-words border-t border-[var(--border)] pt-1 text-[11px] leading-4 text-[var(--text-secondary)]">
                    {item.snippet}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {hasSnippets && (
        <button
          type="button"
          onClick={() => setShowSnippets((prev) => !prev)}
          aria-expanded={showSnippets}
          className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          {showSnippets ? (
            <>
              <ChevronUp size={12} aria-hidden="true" />
              Hide matched snippet
            </>
          ) : (
            <>
              <ChevronDown size={12} aria-hidden="true" />
              View matched snippet
            </>
          )}
        </button>
      )}
    </div>
  );
}

export default RequirementGroupCard;
