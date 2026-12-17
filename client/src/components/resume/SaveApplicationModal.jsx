import { useEffect, useRef, useState } from "react";
import { Briefcase, X } from "lucide-react";
import api from "../../services/api";

const INITIAL_FORM = {
  company: "",
  role: "",
  location: "",
  salary: "",
  jobUrl: "",
  notes: "",
};

function SaveApplicationModal({ onClose, onSaved, initialValues = null }) {
  const [form, setForm] = useState(() => ({
    ...INITIAL_FORM,
    company: initialValues?.company || "",
    role: initialValues?.role || "",
    location: initialValues?.location || "",
    salary: initialValues?.salary || "",
    jobUrl: initialValues?.jobUrl || "",
    notes: "",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const inFlightRef = useRef(false);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (inFlightRef.current || saving) return;

    if (!form.company.trim()) {
      setError("Company name is required.");
      return;
    }

    if (!form.role.trim()) {
      setError("Job role is required.");
      return;
    }

    inFlightRef.current = true;
    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await api.post("/api/applications", {
        company: form.company.trim(),
        role: form.role.trim(),
        location: form.location.trim(),
        salary: form.salary.trim(),
        jobUrl: form.jobUrl.trim(),
        notes: form.notes.trim(),
        status: "Applied",
        source: "Job Match",
      });

      setSuccess("Application added successfully.");
      setForm(INITIAL_FORM);

      if (onSaved) {
        onSaved(response.data.application);
      }
    } catch (err) {
      setError(err.response?.data?.message || "Failed to add application.");
    } finally {
      setSaving(false);
      inFlightRef.current = false;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-matched-app-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-h-[90dvh]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between border-b border-[var(--border)] px-5 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <Briefcase size={18} />
            </div>

            <div className="min-w-0">
              <h2 id="save-matched-app-title" className="truncate font-semibold">
                Add to Applications
              </h2>
              <p className="truncate text-xs text-[var(--text-muted)]">
                Save this job to your application tracker.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="shrink-0 rounded-lg p-2 text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
            <ModalField
              label="Company *"
              value={form.company}
              onChange={(val) => setForm({ ...form, company: val })}
              placeholder="e.g. TCS"
            />

            <ModalField
              label="Role *"
              value={form.role}
              onChange={(val) => setForm({ ...form, role: val })}
              placeholder="e.g. Software Developer"
            />

            <ModalField
              label="Location"
              value={form.location}
              onChange={(val) => setForm({ ...form, location: val })}
              placeholder="e.g. Bangalore / Remote"
            />

            <ModalField
              label="Salary"
              value={form.salary}
              onChange={(val) => setForm({ ...form, salary: val })}
              placeholder="e.g. 6-8 LPA"
            />

            <ModalField
              label="Job URL"
              type="url"
              value={form.jobUrl}
              onChange={(val) => setForm({ ...form, jobUrl: val })}
              placeholder="https://..."
            />

            <div>
              <label className="text-sm font-medium text-[var(--text-primary)]">
                Notes
              </label>
              <textarea
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
                placeholder="Optional notes..."
                rows={3}
                className="mt-2 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>

            {error && <p className="text-sm text-[var(--error)]">{error}</p>}
            {success && (
              <p className="text-sm text-[var(--success)]">{success}</p>
            )}
          </div>

          <div className="flex shrink-0 gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Briefcase size={17} />
              {saving ? "Saving..." : "Save Application"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ModalField({ label, value, onChange, placeholder, type = "text" }) {
  return (
    <div>
      <label className="text-sm font-medium text-[var(--text-primary)]">
        {label}
      </label>
      <input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
      />
    </div>
  );
}

export default SaveApplicationModal;
