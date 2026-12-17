import { useEffect, useState } from "react";
import {
  Plus,
  Search,
  BriefcaseBusiness,
  CalendarDays,
  Clock3,
  CheckCircle2,
  MoreHorizontal,
  Trash2,
  X,
  Loader2,
  Pencil,
} from "lucide-react";

import api from "../services/api";
import { buildApplicationPayload } from "../lib/applicationPayload";

const statuses = [
  "All",
  "Applied",
  "Screening",
  "Interview",
  "Offer",
  "Rejected",
  "Withdrawn",
];

const statusStyles = {
  Applied:
    "bg-[var(--surface-subtle)] text-[var(--text-secondary)] border-[var(--border)]",
  Screening:
    "bg-[var(--warning-soft)] text-[var(--warning)] border-amber-500/20",
  Interview:
    "bg-[var(--info-soft)] text-[var(--info)] border-blue-500/20",
  Offer:
    "bg-[var(--success-soft)] text-[var(--success)] border-emerald-500/20",
  Rejected:
    "bg-[var(--error-soft)] text-[var(--error)] border-red-500/20",
  Withdrawn:
    "bg-[var(--surface-subtle)] text-[var(--text-muted)] border-[var(--border)]",
};

function Applications() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingApplication, setEditingApplication] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [menuOpen, setMenuOpen] = useState(null);

  const [formData, setFormData] = useState({
    company: "",
    role: "",
    jobUrl: "",
    location: "",
    salary: "",
    status: "Applied",
    appliedDate: "",
    interviewDate: "",
    deadline: "",
    notes: "",
    source: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const loadApplications = async () => {
      try {
        const response = await api.get("/api/applications");
        if (active) {
          setApplications(response.data.applications || []);
        }
      } catch (err) {
        console.error("Failed to fetch applications:", err);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadApplications();

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");
    setSubmitting(true);

    try {
      const payload = buildApplicationPayload(formData, { mode: "create" });
      const response = await api.post("/api/applications", payload);

      setApplications((prev) => [response.data.application, ...prev]);

      setFormData({
        company: "",
        role: "",
        jobUrl: "",
        location: "",
        salary: "",
        status: "Applied",
        appliedDate: "",
        interviewDate: "",
        deadline: "",
        notes: "",
        source: "",
      });

      setShowModal(false);
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to create application."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this application?"
    );

    if (!confirmed) return;

    try {
      await api.delete(`/api/applications/${id}`);

      setApplications((prev) =>
        prev.filter((application) => application._id !== id)
      );

      setMenuOpen(null);
    } catch (err) {
      console.error("Delete error:", err);
    }
  };

  const handleEdit = (application) => {
    setEditingApplication(application);
    setShowEditModal(true);
    setMenuOpen(null);
  };

  const handleUpdate = async (e) => {
    e.preventDefault();

    try {
      const payload = buildApplicationPayload(editingApplication, {
        mode: "update",
      });
      const response = await api.put(
        `/api/applications/${editingApplication._id}`,
        payload
      );

      setApplications((prev) =>
        prev.map((application) =>
          application._id === editingApplication._id
            ? response.data.application
            : application
        )
      );

      setShowEditModal(false);
      setEditingApplication(null);
    } catch (err) {
      console.error("Failed to update application:", err);
    }
  };

  const filteredApplications = applications.filter((application) => {
    const matchesSearch =
      application.company?.toLowerCase().includes(search.toLowerCase()) ||
      application.role?.toLowerCase().includes(search.toLowerCase());

    const matchesStatus =
      statusFilter === "All" || application.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const total = applications.length;
  const applied = applications.filter((app) => app.status === "Applied").length;
  const screening = applications.filter(
    (app) => app.status === "Screening"
  ).length;
  const interviews = applications.filter(
    (app) => app.status === "Interview"
  ).length;
  const offers = applications.filter((app) => app.status === "Offer").length;

  return (
    <div className="space-y-8">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm text-[var(--text-muted)]">Job search</p>

          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            Applications
          </h1>

          <p className="mt-2 max-w-xl text-sm text-[var(--text-secondary)]">
            Track every opportunity, interview and offer from one place.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="flex w-fit items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
        >
          <Plus size={17} />
          Add application
        </button>
      </div>

      {/* Stats */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat icon={BriefcaseBusiness} label="Total" value={total} />
        <Stat icon={Clock3} label="Applied" value={applied} />
        <Stat icon={Clock3} label="Screening" value={screening} />
        <Stat icon={CalendarDays} label="Interviews" value={interviews} />
        <Stat icon={CheckCircle2} label="Offers" value={offers} />
      </div>

      {/* Search / filters */}
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search
            size={18}
            className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
          />

          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search company or role..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-11 pr-4 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-secondary)] outline-none focus:border-[var(--border-strong)]"
        >
          {statuses.map((status) => (
            <option key={status} value={status}>
              {status === "All" ? "All statuses" : status}
            </option>
          ))}
        </select>
      </div>

      {/* Applications list */}
      <div className="overflow-visible rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
        {loading ? (
          <div className="flex min-h-[300px] items-center justify-center">
            <Loader2
              size={24}
              className="animate-spin text-[var(--text-muted)]"
            />
          </div>
        ) : filteredApplications.length === 0 ? (
          <EmptyState onAdd={() => setShowModal(true)} />
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {filteredApplications.map((application) => (
              <div
                key={application._id}
                className="group flex flex-col gap-4 p-5 transition hover:bg-[var(--surface-hover)] md:flex-row md:items-center"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-sm font-semibold text-[var(--text-primary)]">
                  {application.company?.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {application.company}
                    </h3>

                    {application.jobUrl && (
                      <a
                        href={application.jobUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                      >
                        <BriefcaseBusiness size={13} />
                      </a>
                    )}
                  </div>

                  <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                    {application.role}
                  </p>
                </div>

                <div className="hidden min-w-[130px] lg:block">
                  <p className="text-xs text-[var(--text-muted)]">Location</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {application.location || "—"}
                  </p>
                </div>

                <div className="hidden min-w-[110px] lg:block">
                  <p className="text-xs text-[var(--text-muted)]">Applied</p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {application.appliedDate
                      ? new Date(application.appliedDate).toLocaleDateString(
                          "en-IN",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          }
                        )
                      : "—"}
                  </p>
                </div>

                <span
                  className={`w-fit rounded-full border px-3 py-1 text-[11px] font-medium ${
                    statusStyles[application.status] || statusStyles.Applied
                  }`}
                >
                  {application.status}
                </span>

                <div className="relative">
                  <button
                    type="button"
                    aria-label="Application actions"
                    onClick={() =>
                      setMenuOpen(
                        menuOpen === application._id ? null : application._id
                      )
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <MoreHorizontal size={18} />
                  </button>

                  {menuOpen === application._id && (
                    <div className="absolute right-0 top-11 z-40 w-44 rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-1.5 shadow-[var(--shadow-lg)]">
                      <button
                        type="button"
                        onClick={() => handleEdit(application)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil size={14} />
                        Edit application
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(application._id)}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-[var(--error)] transition hover:bg-[var(--error-soft)]"
                      >
                        <Trash2 size={14} />
                        Delete application
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Application Modal */}
      {showModal && (
        <ApplicationModal
          formData={formData}
          handleChange={handleChange}
          handleSubmit={handleSubmit}
          submitting={submitting}
          error={error}
          onClose={() => {
            setShowModal(false);
            setError("");
          }}
        />
      )}

      {showEditModal && editingApplication && (
        <EditApplicationModal
          application={editingApplication}
          setApplication={setEditingApplication}
          onSubmit={handleUpdate}
          onClose={() => {
            setShowEditModal(false);
            setEditingApplication(null);
          }}
        />
      )}
    </div>
  );
}

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)]">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-subtle)]">
        <Icon size={17} className="text-[var(--text-secondary)]" />
      </div>

      <p className="mt-4 text-xs text-[var(--text-muted)]">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
        {value}
      </p>
    </div>
  );
}

function EmptyState({ onAdd }) {
  return (
    <div className="flex min-h-[350px] flex-col items-center justify-center px-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface-subtle)]">
        <BriefcaseBusiness size={24} className="text-[var(--text-muted)]" />
      </div>

      <h3 className="mt-5 text-sm font-medium text-[var(--text-primary)]">
        No applications found
      </h3>

      <p className="mt-2 max-w-sm text-xs leading-5 text-[var(--text-muted)]">
        Start tracking your job search by adding your first application.
      </p>

      <button
        type="button"
        onClick={onAdd}
        className="mt-5 flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
      >
        <Plus size={15} />
        Add application
      </button>
    </div>
  );
}

function ApplicationModal({
  formData,
  handleChange,
  handleSubmit,
  submitting,
  error,
  onClose,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apps-add-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 id="apps-add-modal-title" className="truncate font-semibold">
              Add application
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
              Save a new opportunity to your tracker.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            {error && (
              <div className="rounded-xl border border-red-500/20 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]">
                {error}
              </div>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Company *"
                name="company"
                value={formData.company}
                onChange={handleChange}
                placeholder="e.g. Google"
                required
              />

              <Input
                label="Job title *"
                name="role"
                value={formData.role}
                onChange={handleChange}
                placeholder="e.g. Software Engineer"
                required
              />

              <Input
                label="Location"
                name="location"
                value={formData.location}
                onChange={handleChange}
                placeholder="e.g. Bangalore"
              />

              <Input
                label="Salary"
                name="salary"
                value={formData.salary}
                onChange={handleChange}
                placeholder="e.g. 12-18 LPA"
              />

              <Input
                label="Job URL"
                name="jobUrl"
                value={formData.jobUrl}
                onChange={handleChange}
                placeholder="https://..."
              />

              <Input
                label="Source"
                name="source"
                value={formData.source}
                onChange={handleChange}
                placeholder="LinkedIn, Naukri, Referral..."
              />

              <div>
                <label className="mb-2 block text-xs text-[var(--text-secondary)]">
                  Status
                </label>

                <select
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none"
                >
                  {statuses
                    .filter((status) => status !== "All")
                    .map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                </select>
              </div>

              <Input
                label="Applied date"
                name="appliedDate"
                type="date"
                value={formData.appliedDate}
                onChange={handleChange}
              />

              <Input
                label="Interview date"
                name="interviewDate"
                type="datetime-local"
                value={formData.interviewDate}
                onChange={handleChange}
              />

              <Input
                label="Deadline"
                name="deadline"
                type="date"
                value={formData.deadline}
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="mb-2 block text-xs text-[var(--text-secondary)]">
                Notes
              </label>

              <textarea
                name="notes"
                value={formData.notes}
                onChange={handleChange}
                rows={3}
                placeholder="Add interview notes, recruiter details, preparation tasks..."
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Plus size={15} />
                  Add application
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EditApplicationModal({
  application,
  setApplication,
  onSubmit,
  onClose,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const handleChange = (e) => {
    setApplication({
      ...application,
      [e.target.name]: e.target.value,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="apps-edit-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6 sm:py-5">
          <div className="min-w-0">
            <h2 id="apps-edit-modal-title" className="truncate font-semibold">
              Edit application
            </h2>
            <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
              Update your application details.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X size={18} />
          </button>
        </div>

        <form
          onSubmit={onSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            <div className="grid gap-5 sm:grid-cols-2">
              <Input
                label="Company *"
                name="company"
                value={application.company || ""}
                onChange={handleChange}
                required
              />

              <Input
                label="Job title *"
                name="role"
                value={application.role || ""}
                onChange={handleChange}
                required
              />

              <Input
                label="Location"
                name="location"
                value={application.location || ""}
                onChange={handleChange}
              />

              <Input
                label="Salary"
                name="salary"
                value={application.salary || ""}
                onChange={handleChange}
              />

              <Input
                label="Job URL"
                name="jobUrl"
                value={application.jobUrl || ""}
                onChange={handleChange}
              />

              <Input
                label="Source"
                name="source"
                value={application.source || ""}
                onChange={handleChange}
              />

              <div>
                <label className="mb-2 block text-xs text-[var(--text-secondary)]">
                  Status
                </label>

                <select
                  name="status"
                  value={application.status || "Applied"}
                  onChange={handleChange}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none"
                >
                  <option value="Applied">Applied</option>
                  <option value="Screening">Screening</option>
                  <option value="Interview">Interview</option>
                  <option value="Offer">Offer</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Withdrawn">Withdrawn</option>
                </select>
              </div>

              <Input
                label="Applied date"
                name="appliedDate"
                type="date"
                value={
                  application.appliedDate
                    ? application.appliedDate.slice(0, 10)
                    : ""
                }
                onChange={handleChange}
              />

              <Input
                label="Interview date"
                name="interviewDate"
                type="datetime-local"
                value={
                  application.interviewDate
                    ? application.interviewDate.slice(0, 16)
                    : ""
                }
                onChange={handleChange}
              />

              <Input
                label="Deadline"
                name="deadline"
                type="date"
                value={
                  application.deadline ? application.deadline.slice(0, 10) : ""
                }
                onChange={handleChange}
              />
            </div>

            <div>
              <label className="mb-2 block text-xs text-[var(--text-secondary)]">
                Notes
              </label>

              <textarea
                name="notes"
                value={application.notes || ""}
                onChange={handleChange}
                rows={3}
                placeholder="Add notes..."
                className="w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-4 sm:px-6">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="rounded-xl bg-[var(--cta-bg)] px-5 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
            >
              Save changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Input({
  label,
  name,
  type = "text",
  value,
  onChange,
  placeholder,
  required = false,
}) {
  return (
    <div>
      <label className="mb-2 block text-xs text-[var(--text-secondary)]">
        {label}
      </label>

      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        required={required}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none transition placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
      />
    </div>
  );
}

export default Applications;
