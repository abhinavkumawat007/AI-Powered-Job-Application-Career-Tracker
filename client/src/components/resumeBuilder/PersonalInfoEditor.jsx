import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { createEntryId, RESUME_LIMITS } from "../../lib/resumeTemplateSchema";

function Field({
  id,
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
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full rounded-xl border bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] ${
          error ? "border-red-500/60" : "border-[var(--border)]"
        }`}
      />
      {error && <p className="mt-1 text-xs text-[var(--error)]">{error}</p>}
    </div>
  );
}

function PersonalInfoEditor({
  personalInfo,
  errors = {},
  onChangePersonalInfo,
  onRequestConfirmRemove,
}) {
  const pi = personalInfo || {};
  const links = Array.isArray(pi.additionalLinks) ? pi.additionalLinks : [];
  const canAddLink = links.length < RESUME_LIMITS.personalInfo.additionalLinks;

  const updateField = (field, val) => {
    onChangePersonalInfo(
      {
        ...pi,
        [field]: val,
      },
      `personalInfo.${field}`
    );
  };

  const addLink = () => {
    if (!canAddLink) return;
    onChangePersonalInfo(
      {
        ...pi,
        additionalLinks: [
          ...links,
          { id: createEntryId("lnk"), label: "", url: "" },
        ],
      },
      "personalInfo.additionalLinks"
    );
  };

  const updateLink = (idx, key, val) => {
    const next = links.map((lnk, i) =>
      i === idx ? { ...lnk, [key]: val } : lnk
    );
    onChangePersonalInfo(
      { ...pi, additionalLinks: next },
      `personalInfo.additionalLinks.${idx}.${key}`
    );
  };

  const moveLink = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= links.length) return;
    const next = [...links];
    [next[idx], next[target]] = [next[target], next[idx]];
    onChangePersonalInfo({ ...pi, additionalLinks: next });
  };

  const removeLink = (idx) => {
    const target = links[idx];
    const hasContent = Boolean(target?.label?.trim() || target?.url?.trim());
    const doRemove = () => {
      onChangePersonalInfo({
        ...pi,
        additionalLinks: links.filter((_, i) => i !== idx),
      });
    };
    if (hasContent && onRequestConfirmRemove) {
      onRequestConfirmRemove({
        title: "Remove link",
        message: `Remove "${target.label || target.url}" from Additional Links?`,
        onConfirm: doRemove,
      });
    } else {
      doRemove();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--text-primary)]">
          Personal Information
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Always appears at the top of your resume. Leave any field blank for
          incomplete drafts.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          id="pi-fullName"
          label="Full name"
          value={pi.fullName || ""}
          maxLength={RESUME_LIMITS.personalInfo.fullName}
          onChange={(v) => updateField("fullName", v)}
          placeholder="Candidate full name"
          error={errors["personalInfo.fullName"]}
        />
        <Field
          id="pi-professionalTitle"
          label="Professional title / headline"
          value={pi.professionalTitle || ""}
          maxLength={RESUME_LIMITS.personalInfo.professionalTitle}
          onChange={(v) => updateField("professionalTitle", v)}
          placeholder="e.g. Full-Stack Developer"
          error={errors["personalInfo.professionalTitle"]}
        />
        <Field
          id="pi-email"
          label="Email"
          type="email"
          value={pi.email || ""}
          maxLength={RESUME_LIMITS.personalInfo.email}
          onChange={(v) => updateField("email", v)}
          placeholder="name@example.com"
          error={errors["personalInfo.email"]}
        />
        <Field
          id="pi-phone"
          label="Phone"
          value={pi.phone || ""}
          maxLength={RESUME_LIMITS.personalInfo.phone}
          onChange={(v) => updateField("phone", v)}
          placeholder="+91-0000000000"
          error={errors["personalInfo.phone"]}
        />
        <Field
          id="pi-location"
          label="Location"
          value={pi.location || ""}
          maxLength={RESUME_LIMITS.personalInfo.location}
          onChange={(v) => updateField("location", v)}
          placeholder="City, Country"
          error={errors["personalInfo.location"]}
        />
        <Field
          id="pi-linkedin"
          label="LinkedIn URL"
          type="url"
          value={pi.linkedin || ""}
          maxLength={RESUME_LIMITS.personalInfo.url}
          onChange={(v) => updateField("linkedin", v)}
          placeholder="https://linkedin.com/in/username"
          error={errors["personalInfo.linkedin"]}
        />
        <Field
          id="pi-github"
          label="GitHub URL"
          type="url"
          value={pi.github || ""}
          maxLength={RESUME_LIMITS.personalInfo.url}
          onChange={(v) => updateField("github", v)}
          placeholder="https://github.com/username"
          error={errors["personalInfo.github"]}
        />
        <Field
          id="pi-portfolio"
          label="Portfolio / Website URL"
          type="url"
          value={pi.portfolio || ""}
          maxLength={RESUME_LIMITS.personalInfo.url}
          onChange={(v) => updateField("portfolio", v)}
          placeholder="https://your-site.dev"
          error={errors["personalInfo.portfolio"]}
        />
      </div>

      <div className="space-y-3 border-t border-[var(--border)] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Additional Links ({links.length}/{RESUME_LIMITS.personalInfo.additionalLinks})
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Optional HTTPS links (e.g. LeetCode, Kaggle, Google Scholar).
            </p>
          </div>
          <button
            type="button"
            onClick={addLink}
            disabled={!canAddLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45"
          >
            <Plus size={14} />
            Add Link
          </button>
        </div>

        {links.map((lnk, idx) => (
          <div
            key={lnk.id}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
          >
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-start">
              <div>
                <input
                  type="text"
                  aria-label={`Additional link ${idx + 1} label`}
                  value={lnk.label || ""}
                  maxLength={RESUME_LIMITS.personalInfo.linkLabel}
                  onChange={(e) => updateLink(idx, "label", e.target.value)}
                  placeholder="Label (e.g. LeetCode)"
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                />
                {errors[`personalInfo.additionalLinks.${idx}.label`] && (
                  <p className="mt-1 text-xs text-[var(--error)]">
                    {errors[`personalInfo.additionalLinks.${idx}.label`]}
                  </p>
                )}
              </div>

              <div>
                <input
                  type="url"
                  aria-label={`Additional link ${idx + 1} URL`}
                  value={lnk.url || ""}
                  maxLength={RESUME_LIMITS.personalInfo.url}
                  onChange={(e) => updateLink(idx, "url", e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                />
                {errors[`personalInfo.additionalLinks.${idx}.url`] && (
                  <p className="mt-1 text-xs text-[var(--error)]">
                    {errors[`personalInfo.additionalLinks.${idx}.url`]}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => moveLink(idx, -1)}
                  disabled={idx === 0}
                  aria-label={`Move link ${idx + 1} up`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => moveLink(idx, 1)}
                  disabled={idx === links.length - 1}
                  aria-label={`Move link ${idx + 1} down`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-30"
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => removeLink(idx)}
                  aria-label={`Remove link ${idx + 1}`}
                  className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default PersonalInfoEditor;
