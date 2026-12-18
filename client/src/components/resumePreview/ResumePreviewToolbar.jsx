const ZOOM_OPTIONS = [
  { key: "fit", label: "Fit" },
  { key: "0.75", label: "75%" },
  { key: "1", label: "100%" },
  { key: "1.25", label: "125%" },
];

function ResumePreviewToolbar({
  pageSpec,
  estimatedPages,
  zoomMode,
  effectiveScale,
  onChangeZoom,
}) {
  const effectivePct = Math.round(effectiveScale * 100);

  return (
    <div className="flex flex-col gap-2 border-b border-[var(--border)] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold tracking-wide text-[var(--text-primary)] uppercase">
            Live ATS Preview
          </span>
          <span className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {pageSpec?.key || "A4"}
          </span>
          <span
            title="Estimated from content height against printable page height after margins. Exact page breaks are determined on PDF export."
            className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
          >
            Est. {estimatedPages} {estimatedPages === 1 ? "page" : "pages"} (approx.)
          </span>
        </div>

        <div
          role="group"
          aria-label="Preview zoom"
          className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5"
        >
          {ZOOM_OPTIONS.map((opt) => {
            const active = zoomMode === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeZoom(opt.key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  active
                    ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {opt.key === "fit" ? `Fit (${effectivePct}%)` : opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-[var(--text-muted)]">
        Single-column ATS layout · Page breaks are approximate until exported to PDF.
      </p>
    </div>
  );
}

export default ResumePreviewToolbar;
