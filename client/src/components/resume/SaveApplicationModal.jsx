import { useState } from "react";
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

function SaveApplicationModal({ onClose, onSaved }) {
  const [form, setForm] = useState(INITIAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!form.company.trim()) {
      setError("Company name is required.");
      return;
    }

    if (!form.role.trim()) {
      setError("Job role is required.");
      return;
    }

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
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-lg)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <Briefcase size={18} />
            </div>

            <div>
              <h2 className="font-semibold">Add to Applications</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Save this job to your application tracker.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-2 text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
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

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-3 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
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
