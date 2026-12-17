import { AlertTriangle, ShieldCheck } from "lucide-react";
import StatusBadge from "./StatusBadge";

function EligibilityStatusCard({ eligibility, matchScore }) {
  if (!eligibility) return null;

  const isMismatch = eligibility.status === "Does not meet stated requirements";
  const isInsufficient = eligibility.status === "Insufficient evidence";
  const highScoreWarning =
    typeof matchScore === "number" &&
    matchScore >= 65 &&
    (isMismatch || isInsufficient);

  const containerBorder = isMismatch
    ? "border-red-500/35 bg-[var(--error-soft)]"
    : isInsufficient
      ? "border-amber-500/35 bg-[var(--warning-soft)]"
      : "border-[var(--border)] bg-[var(--surface-subtle)]";

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${containerBorder}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {isMismatch || isInsufficient ? (
            <AlertTriangle
              size={18}
              aria-hidden="true"
              className={
                isMismatch ? "shrink-0 text-[var(--error)]" : "shrink-0 text-[var(--warning)]"
              }
            />
          ) : (
            <ShieldCheck
              size={18}
              aria-hidden="true"
              className="shrink-0 text-[var(--success)]"
            />
          )}
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Mandatory Eligibility Check
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Evaluated independently of your numerical Job Match Score
            </p>
          </div>
        </div>

        <StatusBadge status={eligibility.status} />
      </div>

      {highScoreWarning && (
        <p className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)]">
          Notice: Your technical overlap score ({matchScore}/100) does not
          override {isMismatch ? "a confirmed mandatory prerequisite mismatch" : "missing mandatory eligibility evidence"}.
        </p>
      )}

      {Array.isArray(eligibility.checks) && eligibility.checks.length > 0 && (
        <ul className="mt-3 space-y-2">
          {eligibility.checks.map((chk) => (
            <li
              key={chk.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">
                  {chk.label}
                </span>
                <StatusBadge status={chk.status} />
              </div>
              {chk.detail && (
                <p className="mt-1 break-words leading-5 text-[var(--text-secondary)]">
                  {chk.detail}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {eligibility.disclosure && (
        <p className="mt-3 text-[11px] leading-4 text-[var(--text-muted)]">
          {eligibility.disclosure}
        </p>
      )}
    </div>
  );
}

export default EligibilityStatusCard;
