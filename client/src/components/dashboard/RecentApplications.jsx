import { useNavigate } from "react-router-dom";
import { MoreHorizontal } from "lucide-react";

const statusStyles = {
  Interview: "bg-[var(--info-soft)] text-[var(--info)]",
  Applied: "bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
  Screening: "bg-[var(--warning-soft)] text-[var(--warning)]",
  Rejected: "bg-[var(--error-soft)] text-[var(--error)]",
  Offer: "bg-[var(--success-soft)] text-[var(--success)]",
  Withdrawn: "bg-[var(--surface-subtle)] text-[var(--text-muted)]",
};

function RecentApplications({ applications = [] }) {
  const navigate = useNavigate();

  const recentApplications = [...applications]
    .sort(
      (a, b) =>
        new Date(b.createdAt || b.appliedDate) -
        new Date(a.createdAt || a.appliedDate)
    )
    .slice(0, 5);

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] px-6 py-5">
        <div>
          <h3 className="font-semibold text-[var(--text-primary)]">
            Recent applications
          </h3>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Keep track of your latest applications
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/applications")}
          className="text-sm text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          View all
        </button>
      </div>

      <div className="divide-y divide-[var(--border)]">
        {recentApplications.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm text-[var(--text-secondary)]">
              No applications yet.
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Add your first job application to see it here.
            </p>
          </div>
        ) : (
          recentApplications.map((application) => (
            <div
              key={application._id}
              className="flex items-center gap-4 px-6 py-4 transition hover:bg-[var(--surface-hover)]"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-sm font-semibold text-[var(--text-primary)]">
                {application.company?.charAt(0)?.toUpperCase()}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                  {application.company}
                </p>

                <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                  {application.role}
                </p>
              </div>

              <p className="hidden text-xs text-[var(--text-muted)] md:block">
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

              <span
                className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                  statusStyles[application.status] ||
                  "bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                }`}
              >
                {application.status}
              </span>

              <button
                type="button"
                onClick={() => navigate("/applications")}
                aria-label={`View ${application.company} in applications`}
                className="text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                <MoreHorizontal size={18} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export default RecentApplications;
