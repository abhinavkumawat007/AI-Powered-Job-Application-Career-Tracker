import { Info, ShieldAlert } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { getCriterionLabel } from "../../lib/assessmentAdapters";

function formatUnverifiedEntry(item) {
  if (typeof item === "string") {
    const colonIdx = item.indexOf(":");
    if (colonIdx > 0 && colonIdx < 40) {
      const prefix = item.slice(0, colonIdx).trim();
      const rest = item.slice(colonIdx + 1).trim();
      if (/^[a-z0-9_]+$/.test(prefix)) {
        return `${getCriterionLabel(prefix)}: ${rest}`;
      }
    }
    return item;
  }
  if (item && typeof item === "object") {
    const label = item.id ? getCriterionLabel(item.id, item.label || item.id) : item.label || "Check";
    return item.reason ? `${label}: ${item.reason}` : label;
  }
  return "";
}

function AssessmentScoreCard({
  title,
  subtitle,
  version,
  score,
  scoreRange = null,
  isBetaHeuristic = true,
  heuristicDisclosure = "",
  assessmentStatus,
  assessmentCoverage,
  rawCoverage,
  minCoverageThreshold = 75,
  totals,
  unverifiedItems = [],
  methodologyNote,
  emptyReason,
  icon: Icon,
  headerSlot = null,
  children = null,
}) {
  const hasNumericScore = typeof score === "number" && Number.isFinite(score);
  const hasRangeObj =
    scoreRange &&
    typeof scoreRange === "object" &&
    typeof scoreRange.min === "number" &&
    typeof scoreRange.max === "number";
  const showExactSingle = Boolean(hasRangeObj && scoreRange.isExact);
  const showRange = Boolean(hasRangeObj && !scoreRange.isExact);
  const showUnrangedAssessedOnly = Boolean(hasNumericScore && !hasRangeObj);

  const rawEarned = totals?.confirmedEarnedPoints ?? totals?.rawEarnedPoints ?? null;
  const assessable = totals?.assessableWeight ?? totals?.assessableApplicableWeight ?? null;
  const applicable = totals?.applicableWeight ?? totals?.totalApplicableWeight ?? null;
  const unverifiedWeight =
    totals?.unverifiedWeight ??
    (typeof applicable === "number" && typeof assessable === "number"
      ? Math.max(0, Math.round((applicable - assessable) * 100) / 100)
      : null);
  const normalizedUnverified = Array.isArray(unverifiedItems)
    ? unverifiedItems.map(formatUnverifiedEntry).filter(Boolean)
    : [];
  const hasUnverifiedChecks = (unverifiedWeight || 0) > 0 || normalizedUnverified.length > 0;

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
      {/* Card Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <Icon size={18} aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <h2 className="truncate font-semibold text-[var(--text-primary)]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            status={
              assessmentStatus === "completed"
                ? hasUnverifiedChecks
                  ? "Partially assessed"
                  : "Completed"
                : assessmentStatus === "unreadable"
                  ? "Unreadable"
                  : "Insufficient evidence"
            }
          />
          {isBetaHeuristic && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)]">
              Beta Heuristic
            </span>
          )}
          {version && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] text-[var(--text-muted)]">
              {version}
            </span>
          )}
        </div>
      </div>

      {/* Primary Score Range / Exact Score & Coverage */}
      <div className="mt-5 grid gap-4 sm:grid-cols-[235px_1fr]">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:p-5">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {showRange
              ? "Possible Score Range"
              : showUnrangedAssessedOnly
                ? "Assessed Score (Legacy Cache)"
                : "Deterministic Score"}
          </p>

          {showRange ? (
            <>
              <div className="mt-2 flex items-baseline">
                <span className="text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
                  {scoreRange.displayText}
                </span>
                <span className="ml-1.5 text-sm text-[var(--text-muted)]">
                  /100
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={`${title} range ${scoreRange.min} to ${scoreRange.max} out of 100`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={scoreRange.min}
                className="relative mt-3.5 h-2.5 overflow-hidden rounded-full bg-[var(--border)]"
              >
                <div
                  className="h-full rounded-l-full bg-[var(--accent)] transition-all duration-500 motion-reduce:transition-none"
                  style={{ width: `${scoreRange.min}%` }}
                />
                <div
                  className="absolute top-0 h-full bg-[var(--accent)]/35"
                  style={{
                    left: `${scoreRange.min}%`,
                    width: `${Math.max(0, scoreRange.max - scoreRange.min)}%`,
                  }}
                />
              </div>

              <dl className="mt-3 space-y-1 text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between gap-2">
                  <dt>Confirmed earned:</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">
                    {rawEarned} / {applicable} pts
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Unverified weight:</dt>
                  <dd className="font-semibold text-[var(--info)]">
                    {unverifiedWeight} pts
                  </dd>
                </div>
              </dl>
            </>
          ) : showExactSingle ? (
            <>
              <div className="mt-2 flex items-baseline">
                <span className="text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                  {score}
                </span>
                <span className="ml-1 text-base text-[var(--text-muted)]">
                  /100
                </span>
              </div>

              <div
                role="progressbar"
                aria-label={`${title} score`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={score}
                className="mt-4 h-2 overflow-hidden rounded-full bg-[var(--border)]"
              >
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-500 motion-reduce:transition-none"
                  style={{ width: `${score}%` }}
                />
              </div>

              <dl className="mt-3 space-y-1 text-[11px] text-[var(--text-secondary)]">
                <div className="flex justify-between gap-2">
                  <dt>Confirmed earned:</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">
                    {rawEarned} / {applicable} pts
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Unverified weight:</dt>
                  <dd className="font-semibold text-[var(--text-primary)]">0 pts</dd>
                </div>
              </dl>
            </>
          ) : showUnrangedAssessedOnly ? (
            <>
              <div className="mt-2 flex items-baseline">
                <span className="text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                  {score}
                </span>
                <span className="ml-1 text-sm text-[var(--text-muted)]">
                  % assessed
                </span>
              </div>
              <p className="mt-2 text-[11px] leading-4 text-[var(--text-muted)]">
                Assessed checks only ({rawEarned}/{assessable} pts). Re-run analysis to view full range with {unverifiedWeight} unverified pts.
              </p>
            </>
          ) : (
            <div className="mt-2 space-y-2">
              <div className="flex items-center gap-2 text-[var(--info)]">
                <ShieldAlert size={20} aria-hidden="true" />
                <span className="text-lg font-semibold">Unavailable</span>
              </div>
              <p className="text-xs leading-5 text-[var(--text-muted)]">
                {emptyReason ||
                  `Score withheld because assessable coverage (${rawCoverage ?? assessmentCoverage}%) did not meet the ${minCoverageThreshold}% threshold or meaningful content gate.`}
              </p>
            </div>
          )}
        </div>

        {/* Coverage & Scope Summary */}
        <div className="flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Assessment Coverage
              </span>
              <span className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                {rawCoverage ?? assessmentCoverage}%
                {typeof assessable === "number" && typeof applicable === "number"
                  ? ` (${assessable}/${applicable} pts)`
                  : ""}
              </span>
            </div>

            <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">
              {heuristicDisclosure ||
                `Coverage reflects how much of the applicable rubric weight could be evaluated deterministically (safeguard: ${minCoverageThreshold}%). Ranges reflect unverified criteria — not a statistical confidence interval or hiring probability.`}
            </p>
          </div>

          {headerSlot}
        </div>
      </div>

      {/* Unverified Checks List (visible whenever checks are unverified) */}
      {normalizedUnverified.length > 0 && (
        <div className="mt-4 rounded-xl border border-blue-500/20 bg-[var(--info-soft)]/40 px-3.5 py-2.5 text-xs">
          <p className="font-semibold text-[var(--text-primary)]">
            Unverified Checks ({normalizedUnverified.length})
          </p>
          <ul className="mt-1 space-y-1 text-[var(--text-secondary)]">
            {normalizedUnverified.map((line, idx) => (
              <li key={idx} className="break-words leading-5">
                • {line}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Methodology Disclosure */}
      {methodologyNote && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs leading-5 text-[var(--text-secondary)]">
          <Info
            size={14}
            aria-hidden="true"
            className="mt-0.5 shrink-0 text-[var(--text-muted)]"
          />
          <p>{methodologyNote}</p>
        </div>
      )}

      {children}
    </section>
  );
}

export default AssessmentScoreCard;
