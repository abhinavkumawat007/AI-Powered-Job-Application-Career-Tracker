import { ArrowDown, ArrowUp, Plus, Sparkles, Trash2 } from "lucide-react";
import { createEntryId, RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function SimpleEntryListEditor({
  sectionKey,
  sectionTitle,
  entries,
  isHidden,
  errors = {},
  onChange,
  onImproveAchievement,
  onRequestConfirmRemove,
}) {
  const isAchievements = sectionKey === "achievements";
  const maxEntries = isAchievements
    ? RESUME_LIMITS.achievements.maxEntries
    : RESUME_LIMITS.languages.maxEntries;
  const list = Array.isArray(entries) ? entries : [];

  const addEntry = () => {
    if (list.length >= maxEntries) return;
    if (isAchievements) {
      onChange([...list, { id: createEntryId("ach"), text: "" }]);
    } else {
      onChange([...list, { id: createEntryId("lng"), name: "", proficiency: "" }]);
    }
  };

  const updateEntry = (idx, field, val) => {
    onChange(
      list.map((item, i) => (i === idx ? { ...item, [field]: val } : item)),
      `${sectionKey}.${idx}.${field}`
    );
  };

  const moveEntry = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const removeEntry = (idx) => {
    const item = list[idx];
    const hasContent = isAchievements
      ? Boolean(item?.text?.trim())
      : Boolean(item?.name?.trim() || item?.proficiency?.trim());
    const doRemove = () => onChange(list.filter((_, i) => i !== idx));
    if (hasContent && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: `Remove ${isAchievements ? "achievement" : "language"}`,
        message: `Remove "${item.text || item.name}"?`,
        onConfirm: doRemove,
      });
    } else {
      doRemove();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {sectionTitle}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Entries ({list.length}/{maxEntries}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isHidden && (
            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
              Hidden
            </span>
          )}
          <button
            type="button"
            onClick={addEntry}
            disabled={list.length >= maxEntries}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-45"
          >
            <Plus size={14} />
            Add {isAchievements ? "Achievement" : "Language"}
          </button>
        </div>
      </div>

      {errors[sectionKey] && (
        <p className="text-xs text-[var(--error)]">{errors[sectionKey]}</p>
      )}

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          No {isAchievements ? "achievements" : "languages"} added yet.
        </div>
      ) : (
        <div className="space-y-3">
          {list.map((entry, idx) => (
            <div
              key={entry.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
            >
              <div className="flex items-start gap-2">
                {isAchievements ? (
                  <div className="min-w-0 flex-1">
                    <textarea
                      rows={2}
                      aria-label={`Achievement ${idx + 1}`}
                      value={entry.text || ""}
                      maxLength={RESUME_LIMITS.achievements.text}
                      onChange={(e) => updateEntry(idx, "text", e.target.value)}
                      placeholder="Describe award, recognition, or notable accomplishment..."
                      className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                    />
                    {errors[`achievements.${idx}.text`] && (
                      <p className="mt-1 text-xs text-[var(--error)]">
                        {errors[`achievements.${idx}.text`]}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                    <div>
                      <input
                        type="text"
                        aria-label={`Language ${idx + 1} name`}
                        value={entry.name || ""}
                        maxLength={RESUME_LIMITS.languages.name}
                        onChange={(e) => updateEntry(idx, "name", e.target.value)}
                        placeholder="Language (e.g. English)"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                      {errors[`languages.${idx}.name`] && (
                        <p className="mt-1 text-xs text-[var(--error)]">
                          {errors[`languages.${idx}.name`]}
                        </p>
                      )}
                    </div>
                    <div>
                      <input
                        type="text"
                        aria-label={`Language ${idx + 1} proficiency`}
                        value={entry.proficiency || ""}
                        maxLength={RESUME_LIMITS.languages.proficiency}
                        onChange={(e) =>
                          updateEntry(idx, "proficiency", e.target.value)
                        }
                        placeholder="Proficiency (e.g. Native, Fluent)"
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                      {errors[`languages.${idx}.proficiency`] && (
                        <p className="mt-1 text-xs text-[var(--error)]">
                          {errors[`languages.${idx}.proficiency`]}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex shrink-0 items-center gap-0.5 pt-1">
                  {isAchievements && typeof onImproveAchievement === "function" && (
                    <button
                      type="button"
                      disabled={!String(entry.text || "").trim()}
                      onClick={() => onImproveAchievement({ entryId: entry.id })}
                      aria-label={`Improve achievement ${idx + 1} with AI`}
                      title={
                        String(entry.text || "").trim()
                          ? "Improve achievement with AI"
                          : "Enter achievement text first"
                      }
                      className="rounded-lg p-1.5 text-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                    >
                      <Sparkles size={14} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => moveEntry(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${idx + 1} up`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <ArrowUp size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveEntry(idx, 1)}
                    disabled={idx === list.length - 1}
                    aria-label={`Move ${idx + 1} down`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                  >
                    <ArrowDown size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeEntry(idx)}
                    aria-label={`Remove ${idx + 1}`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default SimpleEntryListEditor;
