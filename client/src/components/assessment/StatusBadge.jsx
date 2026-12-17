import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  MinusCircle,
  XCircle,
} from "lucide-react";

const STATUS_STYLES = {
  passed: {
    label: "Passed",
    Icon: CheckCircle2,
    classes:
      "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]",
  },
  matched: {
    label: "Matched",
    Icon: CheckCircle2,
    classes:
      "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]",
  },
  met: {
    label: "Meets requirements",
    Icon: CheckCircle2,
    classes:
      "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]",
  },
  partially: {
    label: "Partial",
    Icon: AlertTriangle,
    classes:
      "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]",
  },
  failed: {
    label: "Failed",
    Icon: XCircle,
    classes:
      "border-red-500/30 bg-[var(--error-soft)] text-[var(--error)]",
  },
  mismatch: {
    label: "Mismatch",
    Icon: XCircle,
    classes:
      "border-red-500/30 bg-[var(--error-soft)] text-[var(--error)]",
  },
  missing: {
    label: "Not found in resume evidence",
    Icon: XCircle,
    classes:
      "border-red-500/30 bg-[var(--error-soft)] text-[var(--error)]",
  },
  unverified: {
    label: "Unverified",
    Icon: HelpCircle,
    classes:
      "border-blue-500/30 bg-[var(--info-soft)] text-[var(--info)]",
  },
  insufficient: {
    label: "Insufficient evidence",
    Icon: HelpCircle,
    classes:
      "border-blue-500/30 bg-[var(--info-soft)] text-[var(--info)]",
  },
  na: {
    label: "Not applicable",
    Icon: MinusCircle,
    classes:
      "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]",
  },
};

function resolveVariant(rawStatus) {
  const normalized = String(rawStatus || "").trim().toLowerCase();
  if (normalized === "partially assessed") {
    return { ...STATUS_STYLES.unverified, label: "Partially assessed" };
  }
  if (normalized === "completed") {
    return { ...STATUS_STYLES.passed, label: "Assessment Complete" };
  }
  if (normalized === "passed") return STATUS_STYLES.passed;
  if (normalized === "matched") return STATUS_STYLES.matched;
  if (normalized === "met" || normalized === "meets stated requirements") {
    return { ...STATUS_STYLES.met, label: rawStatus === "met" ? "Met" : rawStatus };
  }
  if (normalized.includes("partially")) {
    return { ...STATUS_STYLES.partially, label: rawStatus };
  }
  if (normalized === "failed" || normalized === "unreadable") {
    return { ...STATUS_STYLES.failed, label: rawStatus };
  }
  if (normalized === "mismatch" || normalized === "does not meet stated requirements") {
    return { ...STATUS_STYLES.mismatch, label: rawStatus === "mismatch" ? "Mismatch" : rawStatus };
  }
  if (normalized.includes("missing from resume")) {
    return STATUS_STYLES.missing;
  }
  if (normalized === "unverified") return STATUS_STYLES.unverified;
  if (normalized.includes("insufficient")) {
    return { ...STATUS_STYLES.insufficient, label: rawStatus === "insufficient_evidence" ? "Insufficient evidence" : rawStatus };
  }
  if (normalized === "not applicable" || normalized === "not specified") {
    return { ...STATUS_STYLES.na, label: rawStatus };
  }
  return { ...STATUS_STYLES.unverified, label: rawStatus || "Unknown" };
}

function StatusBadge({ status, className = "" }) {
  const variant = resolveVariant(status);
  const { Icon, label, classes } = variant;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium leading-none ${classes} ${className}`}
    >
      <Icon size={13} aria-hidden="true" className="shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export default StatusBadge;
