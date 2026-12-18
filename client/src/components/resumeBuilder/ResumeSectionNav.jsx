import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Lock,
  Plus,
  UserRound,
} from "lucide-react";
import {
  DEFAULT_SECTION_TITLES,
  RESUME_LIMITS,
} from "../../lib/resumeTemplateSchema";

function getSectionCountBadge(draft, key) {
  if (!draft) return "";
  if (key === "summary") return draft.summary?.trim() ? "Filled" : "Empty";
  if (Array.isArray(draft[key])) return `${draft[key].length}`;
  const custom = (draft.customSections || []).find((s) => s.id === key);
  if (custom) return `${custom.items?.length || 0}`;
  return "";
}

function sectionHasValidationError(errors = {}, key) {
  return Object.keys(errors).some(
    (path) => path === key || path.startsWith(`${key}.`) || (key === "personalInfo" && path === "title")
  );
}

function ResumeSectionNav({
  draft,
  activeSection,
  validationErrors,
  compactHorizontalOnly = false,
  onSelectSection,
  onMoveSection,
  onToggleHidden,
  onAddCustomSection,
}) {
  const order = draft?.sectionMeta?.order || [];
  const hiddenSet = new Set(draft?.sectionMeta?.hiddenSections || []);
  const customTitles = draft?.sectionMeta?.customTitles || {};
  const customMap = new Map(
    (draft?.customSections || []).map((s) => [s.id, s])
  );

  const getLabel = (key) => {
    if (customMap.has(key)) {
      return customMap.get(key).title?.trim() || "Untitled Custom Section";
    }
    return customTitles[key] || DEFAULT_SECTION_TITLES[key] || key;
  };

  const canAddCustom =
    (draft?.customSections?.length || 0) < RESUME_LIMITS.customSections.maxSections;

  return (
    <aside
      aria-label="Resume sections"
      className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-sm)]"
    >
      <div className="mb-2 flex items-center justify-between px-2">
        <p className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
          Sections
        </p>
        <button
          type="button"
          onClick={onAddCustomSection}
          disabled={!canAddCustom}
          title={
            canAddCustom
              ? "Add custom section"
              : "Maximum 5 custom sections reached"
          }
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45"
        >
          <Plus size={12} />
          Custom
        </button>
      </div>

      {/* Accessible dropdown selector on mobile & tablet (< lg) to prevent clipped horizontal tabs */}
      <div className="lg:hidden">
        <label htmlFor="mobile-section-select" className="sr-only">
          Jump to resume section
        </label>
        <select
          id="mobile-section-select"
          aria-label="Jump to resume section"
          value={activeSection}
          onChange={(e) => onSelectSection(e.target.value)}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
        >
          <option value="personalInfo">
            Personal Information
            {sectionHasValidationError(validationErrors, "personalInfo") ? " (!)" : ""}
          </option>
          {order.map((key) => {
            const hidden = hiddenSet.has(key);
            const hasErr = sectionHasValidationError(validationErrors, key);
            const count = getSectionCountBadge(draft, key);
            const statusTags = [
              count ? count : "",
              hidden ? "Hidden" : "",
              hasErr ? "!" : "",
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <option key={key} value={key}>
                {getLabel(key)}
                {statusTags ? ` (${statusTags})` : ""}
              </option>
            );
          })}
        </select>
      </div>

      {/* Wrapped pill switcher for compact Split desktops (lg+ when compactHorizontalOnly) */}
      <div
        className={
          compactHorizontalOnly ? "hidden lg:flex lg:flex-wrap lg:gap-1.5" : "hidden"
        }
      >
        <button
          type="button"
          onClick={() => onSelectSection("personalInfo")}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
            activeSection === "personalInfo"
              ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
              : "border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          <UserRound size={13} />
          Personal Info
        </button>
        {order.map((key) => {
          const active = activeSection === key;
          const hidden = hiddenSet.has(key);
          const hasErr = sectionHasValidationError(validationErrors, key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectSection(key)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                  : "border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              } ${hidden ? "opacity-65" : ""}`}
            >
              {hasErr && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--error)]"
                />
              )}
              <span>{getLabel(key)}</span>
              {hidden && <EyeOff size={12} />}
            </button>
          );
        })}
      </div>

      {/* Desktop vertical navigation with Move Up / Down & Hide/Show */}
      <div
        className={
          compactHorizontalOnly ? "hidden" : "hidden space-y-1 lg:block"
        }
      >
        <button
          type="button"
          onClick={() => onSelectSection("personalInfo")}
          aria-current={activeSection === "personalInfo" ? "step" : undefined}
          className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
            activeSection === "personalInfo"
              ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
              : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          }`}
        >
          <span className="flex min-w-0 items-center gap-2">
            <UserRound size={15} className="shrink-0" />
            <span className="truncate">Personal Info</span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] opacity-75">
            {sectionHasValidationError(validationErrors, "personalInfo") && (
              <span
                title="Has validation issue"
                className="h-2 w-2 rounded-full bg-[var(--error)]"
              />
            )}
            <Lock size={12} aria-label="Pinned first" />
          </span>
        </button>

        {order.map((key, idx) => {
          const active = activeSection === key;
          const hidden = hiddenSet.has(key);
          const hasErr = sectionHasValidationError(validationErrors, key);
          const count = getSectionCountBadge(draft, key);
          const label = getLabel(key);

          return (
            <div
              key={key}
              className={`group flex items-center gap-1 rounded-xl px-2 py-1.5 transition ${
                active
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              }`}
            >
              <button
                type="button"
                onClick={() => onSelectSection(key)}
                aria-current={active ? "step" : undefined}
                className={`flex min-w-0 flex-1 items-center justify-between gap-2 px-1 py-1 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  hidden ? "opacity-60 line-through" : ""
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  {hasErr && (
                    <span
                      title="Has validation error"
                      className="h-2 w-2 shrink-0 rounded-full bg-[var(--error)]"
                    />
                  )}
                  <span className="truncate">{label}</span>
                </span>
                {count && (
                  <span
                    className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] ${
                      active
                        ? "bg-white/15 text-current"
                        : "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>

              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onMoveSection(key, -1)}
                  disabled={idx === 0}
                  aria-label={`Move ${label} up`}
                  className="rounded p-1 opacity-75 hover:opacity-100 disabled:opacity-25"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveSection(key, 1)}
                  disabled={idx === order.length - 1}
                  aria-label={`Move ${label} down`}
                  className="rounded p-1 opacity-75 hover:opacity-100 disabled:opacity-25"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleHidden(key)}
                  aria-label={hidden ? `Show ${label}` : `Hide ${label}`}
                  title={hidden ? "Show section" : "Hide section (keeps data)"}
                  className="rounded p-1 opacity-75 hover:opacity-100"
                >
                  {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

export default ResumeSectionNav;
