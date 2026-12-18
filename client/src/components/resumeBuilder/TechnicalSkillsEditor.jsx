import { useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { createEntryId, RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function TechnicalSkillsEditor({
  sectionTitle,
  groups,
  isHidden,
  errors = {},
  onChange,
  onRequestConfirmRemove,
}) {
  const list = Array.isArray(groups) ? groups : [];
  const [skillInputs, setSkillInputs] = useState({});
  const canAddGroup = list.length < RESUME_LIMITS.technicalSkills.maxGroups;

  const addGroup = () => {
    if (!canAddGroup) return;
    onChange([
      ...list,
      { id: createEntryId("skl"), category: "", items: [] },
    ]);
  };

  const updateGroupCategory = (idx, category) => {
    onChange(
      list.map((g, i) => (i === idx ? { ...g, category } : g)),
      `technicalSkills.${idx}.category`
    );
  };

  const moveGroup = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const removeGroup = (idx) => {
    const target = list[idx];
    const hasContent = Boolean(target?.category?.trim() || target?.items?.length);
    const doRemove = () => onChange(list.filter((_, i) => i !== idx));
    if (hasContent && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: "Remove skill category",
        message: `Remove "${target.category || "Untitled Category"}" and its ${target.items?.length || 0} skill(s)?`,
        onConfirm: doRemove,
      });
    } else {
      doRemove();
    }
  };

  const addSkillItem = (idx) => {
    const group = list[idx];
    if (!group) return;
    const raw = (skillInputs[group.id] || "").trim();
    if (!raw) return;
    if ((group.items?.length || 0) >= RESUME_LIMITS.technicalSkills.maxItems) return;

    const pieces = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const nextItems = [...(group.items || [])];
    for (const p of pieces) {
      if (nextItems.length >= RESUME_LIMITS.technicalSkills.maxItems) break;
      nextItems.push(p.slice(0, RESUME_LIMITS.technicalSkills.item));
    }

    onChange(
      list.map((g, i) => (i === idx ? { ...g, items: nextItems } : g)),
      `technicalSkills.${idx}.items`
    );
    setSkillInputs((prev) => ({ ...prev, [group.id]: "" }));
  };

  const moveSkillItem = (groupIdx, itemIdx, dir) => {
    const group = list[groupIdx];
    if (!group) return;
    const items = [...(group.items || [])];
    const target = itemIdx + dir;
    if (target < 0 || target >= items.length) return;
    [items[itemIdx], items[target]] = [items[target], items[itemIdx]];
    onChange(list.map((g, i) => (i === groupIdx ? { ...g, items } : g)));
  };

  const removeSkillItem = (groupIdx, itemIdx) => {
    const group = list[groupIdx];
    if (!group) return;
    const nextItems = (group.items || []).filter((_, j) => j !== itemIdx);
    onChange(list.map((g, i) => (i === groupIdx ? { ...g, items: nextItems } : g)));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {sectionTitle || "Technical Skills"}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Organize custom categories (e.g. Languages, Backend, DevOps, Testing). Not restricted to any preset list.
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
            onClick={addGroup}
            disabled={!canAddGroup}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45"
          >
            <Plus size={14} />
            Add Category
          </button>
        </div>
      </div>

      {errors.technicalSkills && (
        <p className="text-xs text-[var(--error)]">{errors.technicalSkills}</p>
      )}

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          No skill categories yet. Add one to group your technologies cleanly.
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((group, idx) => (
            <div
              key={group.id}
              className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <label
                    htmlFor={`skill-cat-${group.id}`}
                    className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Category name
                  </label>
                  <input
                    id={`skill-cat-${group.id}`}
                    type="text"
                    value={group.category || ""}
                    maxLength={RESUME_LIMITS.technicalSkills.category}
                    onChange={(e) => updateGroupCategory(idx, e.target.value)}
                    placeholder="e.g. Programming Languages"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                  />
                  {errors[`technicalSkills.${idx}.category`] && (
                    <p className="mt-1 text-xs text-[var(--error)]">
                      {errors[`technicalSkills.${idx}.category`]}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 pt-5">
                  <button
                    type="button"
                    onClick={() => moveGroup(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move category ${idx + 1} up`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveGroup(idx, 1)}
                    disabled={idx === list.length - 1}
                    aria-label={`Move category ${idx + 1} down`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeGroup(idx)}
                    aria-label={`Remove category ${idx + 1}`}
                    className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    aria-label={`Add skill to ${group.category || `category ${idx + 1}`}`}
                    value={skillInputs[group.id] || ""}
                    maxLength={RESUME_LIMITS.technicalSkills.item * 3}
                    onChange={(e) =>
                      setSkillInputs((prev) => ({
                        ...prev,
                        [group.id]: e.target.value,
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addSkillItem(idx);
                      }
                    }}
                    placeholder="Type skill(s), comma-separated (e.g. C++, Node.js)"
                    className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                  />
                  <button
                    type="button"
                    onClick={() => addSkillItem(idx)}
                    disabled={
                      (group.items?.length || 0) >=
                      RESUME_LIMITS.technicalSkills.maxItems
                    }
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
                  >
                    <Plus size={14} />
                    Add
                  </button>
                </div>

                {errors[`technicalSkills.${idx}.items`] && (
                  <p className="mt-1 text-xs text-[var(--error)]">
                    {errors[`technicalSkills.${idx}.items`]}
                  </p>
                )}

                {Array.isArray(group.items) && group.items.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {group.items.map((item, j) => (
                      <span
                        key={`${group.id}_item_${j}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                      >
                        <span>{item}</span>
                        <button
                          type="button"
                          onClick={() => moveSkillItem(idx, j, -1)}
                          disabled={j === 0}
                          aria-label={`Move ${item} earlier`}
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                        >
                          <ArrowLeft size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveSkillItem(idx, j, 1)}
                          disabled={j === group.items.length - 1}
                          aria-label={`Move ${item} later`}
                          className="text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25"
                        >
                          <ArrowRight size={11} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeSkillItem(idx, j)}
                          aria-label={`Remove ${item}`}
                          className="text-[var(--text-muted)] hover:text-[var(--error)]"
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default TechnicalSkillsEditor;
