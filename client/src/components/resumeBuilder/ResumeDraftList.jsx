import {
  FilePenLine,
  FileUp,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";

function formatDateLabel(dateString) {
  if (!dateString) return "Recently updated";
  const parsed = new Date(dateString);
  if (Number.isNaN(parsed.getTime())) return "Recently updated";
  return parsed.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ResumeDraftList({
  resumes,
  pagination,
  loadingList,
  loadingMore,
  loadingResume,
  listError,
  loadError,
  creating,
  deletingId,
  onCreateDraft,
  onOpenImportModal,
  importButtonRef,
  onOpenResume,
  onRequestDelete,
  onRetryList,
  onLoadMore,
}) {
  const hasMore = pagination && pagination.page < pagination.totalPages;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[var(--text-muted)] uppercase">
            Resume Studio · Structured Editor
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            ATS Resume Builder
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            Create and edit structured resumes built for the single-column ATS
            schema. Live preview and text-selectable PDF export arrive in upcoming
            milestones.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onRetryList}
            disabled={loadingList}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
          >
            <RefreshCw size={15} className={loadingList ? "animate-spin" : ""} />
            Refresh
          </button>

          {typeof onOpenImportModal === "function" && (
            <button
              ref={importButtonRef}
              type="button"
              onClick={onOpenImportModal}
              disabled={creating || loadingResume}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <FileUp size={16} />
              Import PDF
            </button>
          )}

          <button
            type="button"
            onClick={onCreateDraft}
            disabled={creating || loadingResume}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {creating ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Plus size={16} />
            )}
            {creating ? "Creating Draft..." : "New Empty Draft"}
          </button>
        </div>
      </div>

      {(listError || loadError) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/25 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]"
        >
          <span>{listError || loadError}</span>
          {listError && (
            <button
              type="button"
              onClick={onRetryList}
              className="rounded-lg border border-red-500/30 px-3 py-1 text-xs font-medium hover:bg-red-500/10"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {loadingList ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-40 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
            />
          ))}
        </div>
      ) : resumes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--text-primary)]">
            <FilePenLine size={22} />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
            No saved resume drafts yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
            Start with a clean empty draft and fill in only the sections you need.
            Incomplete drafts can be saved anytime.
          </p>
          <button
            type="button"
            onClick={onCreateDraft}
            disabled={creating}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
          >
            <Plus size={16} />
            Create Your First Draft
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resumes.map((resume) => {
              const isDeleting = deletingId === resume._id;
              return (
                <article
                  key={resume._id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="min-w-0 truncate text-base font-semibold text-[var(--text-primary)]">
                        {resume.title || "Untitled Resume"}
                      </h2>
                      <span className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                        Rev {resume.revision}
                      </span>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-1">
                        {resume.sectionCount || 0} populated sections
                      </span>
                      <span className="rounded-md bg-[var(--surface-subtle)] px-2 py-1">
                        Single-Column ATS
                      </span>
                    </div>

                    <p className="mt-3 text-xs text-[var(--text-muted)]">
                      Updated {formatDateLabel(resume.updatedAt)}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
                    <button
                      type="button"
                      onClick={() => onOpenResume(resume._id)}
                      disabled={loadingResume || isDeleting}
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
                    >
                      <FolderOpen size={15} />
                      Open Editor
                    </button>

                    <button
                      type="button"
                      onClick={() => onRequestDelete(resume)}
                      disabled={isDeleting || loadingResume}
                      aria-label={`Delete ${resume.title || "Untitled Resume"}`}
                      className="inline-flex items-center justify-center rounded-xl border border-[var(--border)] p-2 text-[var(--text-muted)] transition hover:border-red-500/30 hover:bg-[var(--error-soft)] hover:text-[var(--error)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
                    >
                      {isDeleting ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Trash2 size={16} />
                      )}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-60"
              >
                {loadingMore && <Loader2 size={15} className="animate-spin" />}
                {loadingMore
                  ? "Loading more..."
                  : `Load More (${resumes.length} of ${pagination.total})`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default ResumeDraftList;
