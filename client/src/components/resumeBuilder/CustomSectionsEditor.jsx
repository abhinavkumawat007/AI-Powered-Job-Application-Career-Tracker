import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { createEntryId, RESUME_LIMITS } from "../../lib/resumeTemplateSchema";
import { BulletsEditor } from "./RepeatableEntrySection";

function CustomSectionsEditor({
  section,
  sectionIndex,
  bulletKeys = {},
  isHidden,
  errors = {},
  onChangeSection,
  onImproveField,
  onDeleteSection,
  onRequestConfirmRemove,
}) {
  const items = Array.isArray(section?.items) ? section.items : [];
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());
  const canAddItem = items.length < RESUME_LIMITS.customSections.maxItems;

  const toggleExpand = (id) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addItem = () => {
    if (!canAddItem) return;
    onChangeSection({
      ...section,
      items: [
        ...items,
        {
          id: createEntryId("cit"),
          heading: "",
          subheading: "",
          dateLabel: "",
          description: "",
          bullets: [],
        },
      ],
    });
  };

  const updateItem = (idx, field, val, errKey, bulletOp = null) => {
    onChangeSection(
      {
        ...section,
        items: items.map((it, i) => (i === idx ? { ...it, [field]: val } : it)),
      },
      errKey || `customSections.${sectionIndex}.items.${idx}.${field}`,
      bulletOp
    );
  };

  const moveItem = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeSection({ ...section, items: next });
  };

  const removeItem = (idx) => {
    const target = items[idx];
    const hasContent = Boolean(
      target?.heading?.trim() ||
        target?.description?.trim() ||
        (Array.isArray(target?.bullets) && target.bullets.some((b) => b.trim()))
    );
    const doRemove = () =>
      onChangeSection({
        ...section,
        items: items.filter((_, i) => i !== idx),
      });
    if (hasContent && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: "Remove custom entry",
        message: `Remove "${target.heading || `Entry #${idx + 1}`}"?`,
        onConfirm: doRemove,
      });
    } else {
      doRemove();
    }
  };

  const requestDeleteSection = () => {
    const hasContent = Boolean(section?.title?.trim() || items.length > 0);
    if (hasContent && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: "Delete custom section",
        message: `Delete custom section "${section.title || "Untitled"}" and all ${items.length} entry(s)?`,
        onConfirm: onDeleteSection,
      });
    } else {
      onDeleteSection();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <label
            htmlFor={`custom-sec-title-${section.id}`}
            className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
          >
            Custom section title
          </label>
          <input
            id={`custom-sec-title-${section.id}`}
            type="text"
            value={section.title || ""}
            maxLength={RESUME_LIMITS.customSections.title}
            onChange={(e) =>
              onChangeSection(
                { ...section, title: e.target.value },
                `customSections.${sectionIndex}.title`
              )
            }
            placeholder="e.g. Open Source, Publications, Volunteering"
            className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
          />
          {errors[`customSections.${sectionIndex}.title`] && (
            <p className="mt-1 text-xs text-[var(--error)]">
              {errors[`customSections.${sectionIndex}.title`]}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-5">
          {isHidden && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
              Hidden
            </span>
          )}
          <button
            type="button"
            onClick={requestDeleteSection}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] px-3 py-2 text-xs font-medium text-[var(--error)] hover:opacity-90"
          >
            <Trash2 size={13} />
            Delete Section
          </button>
          <button
            type="button"
            onClick={addItem}
            disabled={!canAddItem}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-xs font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] disabled:opacity-45"
          >
            <Plus size={14} />
            Add Entry
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          No entries in this custom section yet.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, idx) => {
            const isCollapsed = collapsedIds.has(item.id);
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(item.id)}
                    aria-expanded={!isCollapsed}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {isCollapsed ? (
                      <ChevronRight size={16} />
                    ) : (
                      <ChevronDown size={16} />
                    )}
                    <span className="truncate">
                      {item.heading?.trim() || `Entry #${idx + 1}`}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move custom entry ${idx + 1} up`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(idx, 1)}
                      disabled={idx === items.length - 1}
                      aria-label={`Move custom entry ${idx + 1} down`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(idx)}
                      aria-label={`Remove custom entry ${idx + 1}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="space-y-3.5 border-t border-[var(--border)] p-4">
                    <div className="grid gap-3.5 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                          Heading
                        </label>
                        <input
                          type="text"
                          value={item.heading || ""}
                          maxLength={RESUME_LIMITS.customSections.heading}
                          onChange={(e) =>
                            updateItem(idx, "heading", e.target.value)
                          }
                          placeholder="Title or role"
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                          Subheading
                        </label>
                        <input
                          type="text"
                          value={item.subheading || ""}
                          maxLength={RESUME_LIMITS.customSections.subheading}
                          onChange={(e) =>
                            updateItem(idx, "subheading", e.target.value)
                          }
                          placeholder="Organization or context"
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                          Date / period label
                        </label>
                        <input
                          type="text"
                          value={item.dateLabel || ""}
                          maxLength={RESUME_LIMITS.customSections.dateLabel}
                          onChange={(e) =>
                            updateItem(idx, "dateLabel", e.target.value)
                          }
                          placeholder="e.g. 2025 - Present"
                          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <label className="block text-xs font-medium text-[var(--text-secondary)]">
                          Description (optional)
                        </label>
                        {typeof onImproveField === "function" && (
                          <button
                            type="button"
                            disabled={!String(item.description || "").trim()}
                            onClick={() =>
                              onImproveField({
                                sectionKey: "customSections",
                                fieldType: "custom_description",
                                customSectionId: section.id,
                                entryId: item.id,
                              })
                            }
                            aria-label={`Improve custom description ${idx + 1} with AI`}
                            className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                          >
                            <Sparkles size={12} />
                            Improve with AI
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={item.description || ""}
                        maxLength={RESUME_LIMITS.customSections.description}
                        onChange={(e) =>
                          updateItem(idx, "description", e.target.value)
                        }
                        placeholder="Details or context..."
                        className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>

                    <BulletsEditor
                      entryId={item.id}
                      bullets={item.bullets}
                      bulletIds={bulletKeys[item.id]}
                      maxBullets={RESUME_LIMITS.customSections.maxBullets}
                      maxBulletLen={RESUME_LIMITS.customSections.bullet}
                      errorPrefix={`customSections.${sectionIndex}.items.${idx}.bullets`}
                      errors={errors}
                      onChangeBullets={(b, path, bulletOp) =>
                        updateItem(idx, "bullets", b, path, bulletOp)
                      }
                      onImproveBullet={
                        typeof onImproveField === "function"
                          ? ({ bulletId }) =>
                              onImproveField({
                                sectionKey: "customSections",
                                fieldType: "custom_bullet",
                                customSectionId: section.id,
                                entryId: item.id,
                                bulletId,
                              })
                          : undefined
                      }
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default CustomSectionsEditor;
