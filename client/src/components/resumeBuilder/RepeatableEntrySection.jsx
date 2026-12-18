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
import {
  createEntryId,
  EMPLOYMENT_TYPE_OPTIONS,
  RESUME_LIMITS,
} from "../../lib/resumeTemplateSchema";

function TextInput({
  label,
  value,
  onChange,
  maxLength,
  placeholder,
  type = "text",
  error,
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
        {label}
      </label>
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)] ${
          error ? "border-red-500/60" : "border-[var(--border)]"
        }`}
      />
      {error && <p className="mt-1 text-xs text-[var(--error)]">{error}</p>}
    </div>
  );
}

export function BulletsEditor({
  entryId,
  bullets,
  bulletIds,
  maxBullets,
  maxBulletLen,
  errorPrefix,
  errors = {},
  onChangeBullets,
  onImproveBullet,
}) {
  const list = Array.isArray(bullets) ? bullets : [];

  const addBullet = () => {
    if (list.length >= maxBullets) return;
    onChangeBullets([...list, ""], undefined, { entryId, type: "add" });
  };

  const updateBullet = (idx, value) => {
    onChangeBullets(
      list.map((b, i) => (i === idx ? value : b)),
      `${errorPrefix}.${idx}`,
      { entryId, type: "update", index: idx }
    );
  };

  const moveBullet = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const next = [...list];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangeBullets(next, undefined, { entryId, type: "move", index: idx, dir });
  };

  const removeBullet = (idx) => {
    onChangeBullets(
      list.filter((_, i) => i !== idx),
      undefined,
      { entryId, type: "remove", index: idx }
    );
  };

  return (
    <div className="space-y-2 border-t border-[var(--border)] pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--text-secondary)]">
          Description Bullets ({list.length}/{maxBullets})
        </span>
        <button
          type="button"
          onClick={addBullet}
          disabled={list.length >= maxBullets}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
        >
          <Plus size={12} />
          Add Bullet
        </button>
      </div>

      {errors[errorPrefix] && (
        <p className="text-xs text-[var(--error)]">{errors[errorPrefix]}</p>
      )}

      {list.map((bullet, j) => {
        const bulletId = bulletIds?.[j] || `${entryId || errorPrefix}_${j}`;
        return (
        <div key={bulletId} className="space-y-1">
          <div className="flex items-start gap-1.5">
            <textarea
              rows={2}
              value={bullet}
              maxLength={maxBulletLen}
              aria-label={`Bullet ${j + 1}`}
              onChange={(e) => updateBullet(j, e.target.value)}
              placeholder="Describe concrete contribution, method, or outcome..."
              className={`min-w-0 flex-1 resize-y rounded-xl border bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)] ${
                errors[`${errorPrefix}.${j}`]
                  ? "border-red-500/60"
                  : "border-[var(--border)]"
              }`}
            />
            <div className="flex shrink-0 flex-col gap-0.5 pt-1">
              {typeof onImproveBullet === "function" && (
                <button
                  type="button"
                  disabled={!String(bullet || "").trim()}
                  onClick={() => onImproveBullet({ bulletId, index: j })}
                  aria-label={`Improve bullet ${j + 1} with AI`}
                  title={String(bullet || "").trim() ? "Improve bullet with AI" : "Enter bullet text first"}
                  className="rounded p-1 text-[var(--accent)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
                >
                  <Sparkles size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={() => moveBullet(j, -1)}
                disabled={j === 0}
                aria-label={`Move bullet ${j + 1} up`}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
              >
                <ArrowUp size={13} />
              </button>
              <button
                type="button"
                onClick={() => moveBullet(j, 1)}
                disabled={j === list.length - 1}
                aria-label={`Move bullet ${j + 1} down`}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] disabled:opacity-30"
              >
                <ArrowDown size={13} />
              </button>
              <button
                type="button"
                onClick={() => removeBullet(j)}
                aria-label={`Remove bullet ${j + 1}`}
                className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          {errors[`${errorPrefix}.${j}`] && (
            <p className="text-xs text-[var(--error)]">
              {errors[`${errorPrefix}.${j}`]}
            </p>
          )}
        </div>
        );
      })}
    </div>
  );
}

const SECTION_CONFIG = {
  education: {
    prefix: "edu",
    max: RESUME_LIMITS.education.maxEntries,
    noun: "Education Entry",
    emptyText: "No education entries yet.",
    createBlank: () => ({
      id: createEntryId("edu"),
      institution: "",
      degree: "",
      fieldOfStudy: "",
      location: "",
      startDate: "",
      endDate: "",
      currentlyStudying: false,
      academicScore: "",
      description: "",
    }),
    getTitle: (e, idx) =>
      e.institution?.trim() || e.degree?.trim() || `Education #${idx + 1}`,
    hasContent: (e) =>
      Boolean(
        e.institution?.trim() ||
          e.degree?.trim() ||
          e.fieldOfStudy?.trim() ||
          e.description?.trim()
      ),
  },
  experience: {
    prefix: "exp",
    max: RESUME_LIMITS.experience.maxEntries,
    noun: "Experience Entry",
    emptyText: "No work, internship, or freelance entries yet.",
    createBlank: () => ({
      id: createEntryId("exp"),
      organization: "",
      role: "",
      employmentType: "",
      location: "",
      startDate: "",
      endDate: "",
      currentlyWorking: false,
      bullets: [],
    }),
    getTitle: (e, idx) =>
      [e.role?.trim(), e.organization?.trim()].filter(Boolean).join(" — ") ||
      `Experience #${idx + 1}`,
    hasContent: (e) =>
      Boolean(
        e.organization?.trim() ||
          e.role?.trim() ||
          (Array.isArray(e.bullets) && e.bullets.some((b) => b.trim()))
      ),
  },
  projects: {
    prefix: "prj",
    max: RESUME_LIMITS.projects.maxEntries,
    noun: "Project",
    emptyText: "No projects added yet.",
    createBlank: () => ({
      id: createEntryId("prj"),
      projectName: "",
      technologies: [],
      startDate: "",
      endDate: "",
      repositoryUrl: "",
      liveUrl: "",
      bullets: [],
    }),
    getTitle: (e, idx) => e.projectName?.trim() || `Project #${idx + 1}`,
    hasContent: (e) =>
      Boolean(
        e.projectName?.trim() ||
          e.technologies?.length ||
          (Array.isArray(e.bullets) && e.bullets.some((b) => b.trim()))
      ),
  },
  certifications: {
    prefix: "crt",
    max: RESUME_LIMITS.certifications.maxEntries,
    noun: "Certification",
    emptyText: "No certifications added yet.",
    createBlank: () => ({
      id: createEntryId("crt"),
      certificationName: "",
      issuer: "",
      issueDate: "",
      expirationDate: "",
      credentialId: "",
      credentialUrl: "",
    }),
    getTitle: (e, idx) =>
      e.certificationName?.trim() || `Certification #${idx + 1}`,
    hasContent: (e) =>
      Boolean(e.certificationName?.trim() || e.issuer?.trim() || e.credentialId?.trim()),
  },
};

function RepeatableEntrySection({
  sectionKey,
  sectionTitle,
  entries,
  bulletKeys = {},
  isHidden,
  errors = {},
  onChange,
  onImproveBullet,
  onRequestConfirmRemove,
}) {
  const cfg = SECTION_CONFIG[sectionKey];
  const list = Array.isArray(entries) ? entries : [];
  const [collapsedIds, setCollapsedIds] = useState(() => new Set());
  const [techInputs, setTechInputs] = useState({});

  const toggleExpand = (id) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const addEntry = () => {
    if (list.length >= cfg.max) return;
    onChange([...list, cfg.createBlank()]);
  };

  const updateEntry = (idx, field, value, errPath, bulletOp = null) => {
    onChange(
      list.map((entry, i) => (i === idx ? { ...entry, [field]: value } : entry)),
      errPath || `${sectionKey}.${idx}.${field}`,
      bulletOp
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
    const target = list[idx];
    const doRemove = () => onChange(list.filter((_, i) => i !== idx));
    if (cfg.hasContent(target) && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: `Remove ${cfg.noun}`,
        message: `Remove "${cfg.getTitle(target, idx)}"? This removes its saved details once you save.`,
        onConfirm: doRemove,
      });
    } else {
      doRemove();
    }
  };

  const addTechnologies = (idx) => {
    const entry = list[idx];
    if (!entry) return;
    const raw = (techInputs[entry.id] || "").trim();
    if (!raw) return;
    const pieces = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const nextTechs = [...(entry.technologies || [])];
    for (const p of pieces) {
      if (nextTechs.length >= RESUME_LIMITS.projects.maxTechnologies) break;
      nextTechs.push(p.slice(0, RESUME_LIMITS.projects.technology));
    }
    updateEntry(idx, "technologies", nextTechs, `projects.${idx}.technologies`);
    setTechInputs((prev) => ({ ...prev, [entry.id]: "" }));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">
            {sectionTitle}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Entries ({list.length}/{cfg.max}). Use YYYY, YYYY-MM, MM/YYYY, or Month YYYY for dates.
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
            disabled={list.length >= cfg.max}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45"
          >
            <Plus size={14} />
            Add {cfg.noun}
          </button>
        </div>
      </div>

      {errors[sectionKey] && (
        <p className="text-xs text-[var(--error)]">{errors[sectionKey]}</p>
      )}

      {list.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
          {cfg.emptyText}
        </div>
      ) : (
        <div className="space-y-4">
          {list.map((entry, idx) => {
            const isCollapsed = collapsedIds.has(entry.id);
            const hasEntryError = Object.keys(errors).some((k) =>
              k.startsWith(`${sectionKey}.${idx}.`)
            );

            return (
              <div
                key={entry.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center justify-between gap-2 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => toggleExpand(entry.id)}
                    aria-expanded={!isCollapsed}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {isCollapsed ? (
                      <ChevronRight size={16} className="shrink-0" />
                    ) : (
                      <ChevronDown size={16} className="shrink-0" />
                    )}
                    <span className="truncate">{cfg.getTitle(entry, idx)}</span>
                    {hasEntryError && (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--error)]" />
                    )}
                  </button>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveEntry(idx, -1)}
                      disabled={idx === 0}
                      aria-label={`Move entry ${idx + 1} up`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveEntry(idx, 1)}
                      disabled={idx === list.length - 1}
                      aria-label={`Move entry ${idx + 1} down`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeEntry(idx)}
                      aria-label={`Remove entry ${idx + 1}`}
                      className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="space-y-4 border-t border-[var(--border)] p-4">
                    {sectionKey === "education" && (
                      <>
                        <div className="grid gap-3.5 sm:grid-cols-2">
                          <TextInput
                            label="Institution"
                            value={entry.institution || ""}
                            maxLength={RESUME_LIMITS.education.institution}
                            onChange={(v) => updateEntry(idx, "institution", v)}
                            placeholder="University or Institute"
                            error={errors[`education.${idx}.institution`]}
                          />
                          <TextInput
                            label="Degree"
                            value={entry.degree || ""}
                            maxLength={RESUME_LIMITS.education.degree}
                            onChange={(v) => updateEntry(idx, "degree", v)}
                            placeholder="e.g. B.Tech, M.Sc"
                            error={errors[`education.${idx}.degree`]}
                          />
                          <TextInput
                            label="Field of study"
                            value={entry.fieldOfStudy || ""}
                            maxLength={RESUME_LIMITS.education.fieldOfStudy}
                            onChange={(v) => updateEntry(idx, "fieldOfStudy", v)}
                            placeholder="e.g. Computer Science"
                            error={errors[`education.${idx}.fieldOfStudy`]}
                          />
                          <TextInput
                            label="Location"
                            value={entry.location || ""}
                            maxLength={RESUME_LIMITS.education.location}
                            onChange={(v) => updateEntry(idx, "location", v)}
                            placeholder="City, Country"
                            error={errors[`education.${idx}.location`]}
                          />
                          <TextInput
                            label="Start date"
                            value={entry.startDate || ""}
                            maxLength={RESUME_LIMITS.education.date}
                            onChange={(v) => updateEntry(idx, "startDate", v)}
                            placeholder="e.g. 2023-08"
                            error={errors[`education.${idx}.startDate`]}
                          />
                          <TextInput
                            label="End / expected graduation"
                            value={entry.endDate || ""}
                            maxLength={RESUME_LIMITS.education.date}
                            onChange={(v) => updateEntry(idx, "endDate", v)}
                            placeholder="e.g. Expected May 2027"
                            error={errors[`education.${idx}.endDate`]}
                          />
                          <TextInput
                            label="Academic score / GPA"
                            value={entry.academicScore || ""}
                            maxLength={RESUME_LIMITS.education.academicScore}
                            onChange={(v) => updateEntry(idx, "academicScore", v)}
                            placeholder="e.g. 8.7 CGPA"
                            error={errors[`education.${idx}.academicScore`]}
                          />
                          <div className="flex items-center pt-5">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]">
                              <input
                                type="checkbox"
                                checked={Boolean(entry.currentlyStudying)}
                                onChange={(e) =>
                                  updateEntry(
                                    idx,
                                    "currentlyStudying",
                                    e.target.checked,
                                    `education.${idx}.endDate`
                                  )
                                }
                                className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                              />
                              Currently studying
                            </label>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                            Coursework / Notes (optional)
                          </label>
                          <textarea
                            rows={2}
                            value={entry.description || ""}
                            maxLength={RESUME_LIMITS.education.description}
                            onChange={(e) => updateEntry(idx, "description", e.target.value)}
                            placeholder="Relevant coursework, honors, or thesis topic..."
                            className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                          />
                          {errors[`education.${idx}.description`] && (
                            <p className="mt-1 text-xs text-[var(--error)]">
                              {errors[`education.${idx}.description`]}
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    {sectionKey === "experience" && (
                      <>
                        <div className="grid gap-3.5 sm:grid-cols-2">
                          <TextInput
                            label="Organization"
                            value={entry.organization || ""}
                            maxLength={RESUME_LIMITS.experience.organization}
                            onChange={(v) => updateEntry(idx, "organization", v)}
                            placeholder="Company or team name"
                            error={errors[`experience.${idx}.organization`]}
                          />
                          <TextInput
                            label="Role / Title"
                            value={entry.role || ""}
                            maxLength={RESUME_LIMITS.experience.role}
                            onChange={(v) => updateEntry(idx, "role", v)}
                            placeholder="e.g. Software Engineering Intern"
                            error={errors[`experience.${idx}.role`]}
                          />
                          <div>
                            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                              Employment type
                            </label>
                            <select
                              value={entry.employmentType || ""}
                              onChange={(e) =>
                                updateEntry(idx, "employmentType", e.target.value)
                              }
                              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                            >
                              {EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
                                <option key={opt || "unspecified"} value={opt}>
                                  {opt || "Unspecified"}
                                </option>
                              ))}
                            </select>
                          </div>
                          <TextInput
                            label="Location"
                            value={entry.location || ""}
                            maxLength={RESUME_LIMITS.experience.location}
                            onChange={(v) => updateEntry(idx, "location", v)}
                            placeholder="City or Remote"
                            error={errors[`experience.${idx}.location`]}
                          />
                          <TextInput
                            label="Start date"
                            value={entry.startDate || ""}
                            maxLength={RESUME_LIMITS.experience.date}
                            onChange={(v) => updateEntry(idx, "startDate", v)}
                            placeholder="e.g. 2025-05"
                            error={errors[`experience.${idx}.startDate`]}
                          />
                          <TextInput
                            label="End date"
                            value={entry.endDate || ""}
                            maxLength={RESUME_LIMITS.experience.date}
                            onChange={(v) => updateEntry(idx, "endDate", v)}
                            placeholder="YYYY-MM or Present"
                            error={errors[`experience.${idx}.endDate`]}
                          />
                        </div>

                        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            checked={Boolean(entry.currentlyWorking)}
                            onChange={(e) =>
                              updateEntry(
                                idx,
                                "currentlyWorking",
                                e.target.checked,
                                `experience.${idx}.endDate`
                              )
                            }
                            className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
                          />
                          Currently working here
                        </label>

                        <BulletsEditor
                          entryId={entry.id}
                          bullets={entry.bullets}
                          bulletIds={bulletKeys[entry.id]}
                          maxBullets={RESUME_LIMITS.experience.maxBullets}
                          maxBulletLen={RESUME_LIMITS.experience.bullet}
                          errorPrefix={`experience.${idx}.bullets`}
                          errors={errors}
                          onChangeBullets={(b, path, bulletOp) =>
                            updateEntry(idx, "bullets", b, path, bulletOp)
                          }
                          onImproveBullet={
                            typeof onImproveBullet === "function"
                              ? ({ bulletId }) =>
                                  onImproveBullet({
                                    sectionKey: "experience",
                                    fieldType: "experience_bullet",
                                    entryId: entry.id,
                                    bulletId,
                                  })
                              : undefined
                          }
                        />
                      </>
                    )}

                    {sectionKey === "projects" && (
                      <>
                        <div className="grid gap-3.5 sm:grid-cols-2">
                          <TextInput
                            label="Project name"
                            value={entry.projectName || ""}
                            maxLength={RESUME_LIMITS.projects.projectName}
                            onChange={(v) => updateEntry(idx, "projectName", v)}
                            placeholder="Project title"
                            error={errors[`projects.${idx}.projectName`]}
                          />
                          <div className="grid grid-cols-2 gap-2.5">
                            <TextInput
                              label="Start date"
                              value={entry.startDate || ""}
                              maxLength={RESUME_LIMITS.projects.date}
                              onChange={(v) => updateEntry(idx, "startDate", v)}
                              placeholder="2025-01"
                              error={errors[`projects.${idx}.startDate`]}
                            />
                            <TextInput
                              label="End date"
                              value={entry.endDate || ""}
                              maxLength={RESUME_LIMITS.projects.date}
                              onChange={(v) => updateEntry(idx, "endDate", v)}
                              placeholder="Present"
                              error={errors[`projects.${idx}.endDate`]}
                            />
                          </div>
                          <TextInput
                            label="Repository URL"
                            type="url"
                            value={entry.repositoryUrl || ""}
                            maxLength={RESUME_LIMITS.projects.url}
                            onChange={(v) => updateEntry(idx, "repositoryUrl", v)}
                            placeholder="https://github.com/user/repo"
                            error={errors[`projects.${idx}.repositoryUrl`]}
                          />
                          <TextInput
                            label="Live Demo URL"
                            type="url"
                            value={entry.liveUrl || ""}
                            maxLength={RESUME_LIMITS.projects.url}
                            onChange={(v) => updateEntry(idx, "liveUrl", v)}
                            placeholder="https://app.example.com"
                            error={errors[`projects.${idx}.liveUrl`]}
                          />
                        </div>

                        <div className="space-y-2">
                          <label className="block text-xs font-medium text-[var(--text-secondary)]">
                            Technologies ({entry.technologies?.length || 0}/
                            {RESUME_LIMITS.projects.maxTechnologies})
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={techInputs[entry.id] || ""}
                              onChange={(e) =>
                                setTechInputs((prev) => ({
                                  ...prev,
                                  [entry.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addTechnologies(idx);
                                }
                              }}
                              placeholder="Add technologies, comma-separated (e.g. React, MongoDB)"
                              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                            />
                            <button
                              type="button"
                              onClick={() => addTechnologies(idx)}
                              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                            >
                              Add
                            </button>
                          </div>
                          {Array.isArray(entry.technologies) &&
                            entry.technologies.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {entry.technologies.map((tech, tIdx) => (
                                  <span
                                    key={`${entry.id}_t_${tIdx}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs text-[var(--text-primary)]"
                                  >
                                    {tech}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        updateEntry(
                                          idx,
                                          "technologies",
                                          entry.technologies.filter((_, k) => k !== tIdx)
                                        )
                                      }
                                      aria-label={`Remove ${tech}`}
                                      className="text-[var(--text-muted)] hover:text-[var(--error)]"
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                            )}
                        </div>

                        <BulletsEditor
                          entryId={entry.id}
                          bullets={entry.bullets}
                          bulletIds={bulletKeys[entry.id]}
                          maxBullets={RESUME_LIMITS.projects.maxBullets}
                          maxBulletLen={RESUME_LIMITS.projects.bullet}
                          errorPrefix={`projects.${idx}.bullets`}
                          errors={errors}
                          onChangeBullets={(b, path, bulletOp) =>
                            updateEntry(idx, "bullets", b, path, bulletOp)
                          }
                          onImproveBullet={
                            typeof onImproveBullet === "function"
                              ? ({ bulletId }) =>
                                  onImproveBullet({
                                    sectionKey: "projects",
                                    fieldType: "project_bullet",
                                    entryId: entry.id,
                                    bulletId,
                                  })
                              : undefined
                          }
                        />
                      </>
                    )}

                    {sectionKey === "certifications" && (
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        <TextInput
                          label="Certification name"
                          value={entry.certificationName || ""}
                          maxLength={RESUME_LIMITS.certifications.certificationName}
                          onChange={(v) => updateEntry(idx, "certificationName", v)}
                          placeholder="e.g. AWS Certified Developer"
                          error={errors[`certifications.${idx}.certificationName`]}
                        />
                        <TextInput
                          label="Issuer"
                          value={entry.issuer || ""}
                          maxLength={RESUME_LIMITS.certifications.issuer}
                          onChange={(v) => updateEntry(idx, "issuer", v)}
                          placeholder="Issuing organization"
                          error={errors[`certifications.${idx}.issuer`]}
                        />
                        <TextInput
                          label="Issue date"
                          value={entry.issueDate || ""}
                          maxLength={RESUME_LIMITS.certifications.date}
                          onChange={(v) => updateEntry(idx, "issueDate", v)}
                          placeholder="YYYY-MM"
                          error={errors[`certifications.${idx}.issueDate`]}
                        />
                        <TextInput
                          label="Expiration date (optional)"
                          value={entry.expirationDate || ""}
                          maxLength={RESUME_LIMITS.certifications.date}
                          onChange={(v) => updateEntry(idx, "expirationDate", v)}
                          placeholder="YYYY-MM or Expected YYYY"
                          error={errors[`certifications.${idx}.expirationDate`]}
                        />
                        <TextInput
                          label="Credential ID"
                          value={entry.credentialId || ""}
                          maxLength={RESUME_LIMITS.certifications.credentialId}
                          onChange={(v) => updateEntry(idx, "credentialId", v)}
                          placeholder="Optional credential identifier"
                          error={errors[`certifications.${idx}.credentialId`]}
                        />
                        <TextInput
                          label="Verification URL"
                          type="url"
                          value={entry.credentialUrl || ""}
                          maxLength={RESUME_LIMITS.certifications.credentialUrl}
                          onChange={(v) => updateEntry(idx, "credentialUrl", v)}
                          placeholder="https://..."
                          error={errors[`certifications.${idx}.credentialUrl`]}
                        />
                      </div>
                    )}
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

export default RepeatableEntrySection;
