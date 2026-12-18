import { useEffect } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, X } from "lucide-react";
import {
  DEFAULT_SECTION_TITLES,
  RESUME_LIMITS,
} from "../../lib/resumeTemplateSchema";

function SectionSettingsModal({
  open,
  draft,
  onClose,
  onMoveSection,
  onToggleHidden,
  onRenameSection,
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open || !draft) return null;

  const order = draft.sectionMeta?.order || [];
  const hiddenSet = new Set(draft.sectionMeta?.hiddenSections || []);
  const customTitles = draft.sectionMeta?.customTitles || {};
  const customMap = new Map(
    (draft.customSections || []).map((s) => [s.id, s])
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="section-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <div>
            <h2 id="section-settings-title" className="text-base font-semibold">
              Manage Sections & Headings
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Reorder sections, customize headings, or hide sections without deleting saved entries.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close section settings"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 sm:p-6">
          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm">
            <div className="flex items-center gap-2 font-medium">
              <Lock size={14} className="text-[var(--text-muted)]" />
              <span>Personal Information</span>
            </div>
            <span className="text-xs text-[var(--text-muted)]">
              Fixed first section
            </span>
          </div>

          {order.map((key, idx) => {
            const isCustom = customMap.has(key);
            const customObj = customMap.get(key);
            const defaultLabel = isCustom
              ? customObj?.title || "Untitled Custom Section"
              : DEFAULT_SECTION_TITLES[key] || key;
            const currentHeading = isCustom
              ? customObj?.title || ""
              : customTitles[key] ?? "";
            const isHidden = hiddenSet.has(key);

            return (
              <div
                key={key}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
              >
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`rename-${key}`}
                    className="mb-1 block text-[11px] font-medium text-[var(--text-muted)]"
                  >
                    {isCustom
                      ? "Custom Section Heading"
                      : `${DEFAULT_SECTION_TITLES[key] || key} Heading Override`}
                  </label>
                  <input
                    id={`rename-${key}`}
                    type="text"
                    value={currentHeading}
                    maxLength={
                      isCustom
                        ? RESUME_LIMITS.customSections.title
                        : RESUME_LIMITS.customTitle
                    }
                    onChange={(e) => onRenameSection(key, e.target.value)}
                    placeholder={defaultLabel}
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                  />
                </div>

                <div className="flex shrink-0 items-center gap-1.5 pt-4">
                  <button
                    type="button"
                    onClick={() => onMoveSection(key, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${defaultLabel} up`}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveSection(key, 1)}
                    disabled={idx === order.length - 1}
                    aria-label={`Move ${defaultLabel} down`}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleHidden(key)}
                    aria-label={isHidden ? `Restore ${defaultLabel}` : `Hide ${defaultLabel}`}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      isHidden
                        ? "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                    }`}
                  >
                    {isHidden ? <EyeOff size={14} /> : <Eye size={14} />}
                    {isHidden ? "Hidden" : "Visible"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex shrink-0 justify-end border-t border-[var(--border)] px-5 py-4 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-[var(--cta-bg)] px-5 py-2 text-sm font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default SectionSettingsModal;
