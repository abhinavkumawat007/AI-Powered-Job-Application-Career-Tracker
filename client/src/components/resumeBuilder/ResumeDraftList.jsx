import {
  Copy,
  Download,
  FilePenLine,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { LIST_SORT_OPTIONS } from "../../lib/resumeAutosave";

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
  searchQuery = "",
  sortOption = "updated_desc",
  hasActiveSearch = false,
  loadingList,
  loadingMore,
  loadingResume,
  listError,
  loadError,
  cardFeedback,
  creating,
  duplicatingId = null,
  downloadingPdfId = null,
  renamingId = null,
  deletingId,
  onSearchChange,
  onSortChange,
  onClearSearch,
  onCreateDraft,
  onOpenImportModal,
  importButtonRef,
  onOpenResume,
  onRequestRename,
  onRequestDuplicate,
  onQuickDownloadPdf,
  onRequestDelete,
  onDismissCardFeedback,
  onRetryList,
  onLoadMore,
}) {
  const hasMore = pagination && pagination.page < pagination.totalPages;
  const totalCount = pagination?.total ?? resumes.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium tracking-wide text-[var(--text-muted)] uppercase">
            Resume Studio · Structured Editor
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            ATS Resume Builder
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--text-secondary)]">
            Search, organize, edit, analyze, duplicate, and export single-column ATS
            resumes with automatic draft saving.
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

      {/* Server-wide search & sort controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center sm:justify-between">
        <div className="relative min-w-0 flex-1">
          <label htmlFor="resume-draft-search" className="sr-only">
            Search saved resumes by title
          </label>
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[var(--text-muted)]"
          />
          <input
            id="resume-draft-search"
            type="search"
            value={searchQuery}
            maxLength={100}
            onChange={(e) => onSearchChange?.(e.target.value)}
            placeholder="Search saved resumes by title..."
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] py-2 pr-9 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label="Clear resume search"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
          <div className="flex items-center gap-2">
            <label
              htmlFor="resume-draft-sort"
              className="text-xs font-medium text-[var(--text-secondary)]"
            >
              Sort by
            </label>
            <select
              id="resume-draft-sort"
              value={sortOption}
              onChange={(e) => onSortChange?.(e.target.value)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--border-strong)] focus:outline-none sm:text-sm"
            >
              {LIST_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-[var(--text-muted)]">
            {loadingList
              ? "Updating..."
              : `${resumes.length} of ${totalCount} resume${totalCount === 1 ? "" : "s"}`}
          </span>
        </div>
      </div>

      {cardFeedback && (
        <div
          role={cardFeedback.type === "error" ? "alert" : "status"}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
            cardFeedback.type === "error"
              ? "border-red-500/25 bg-[var(--error-soft)] text-[var(--error)]"
              : "border-emerald-500/30 bg-[var(--success-soft)] text-[var(--success)]"
          }`}
        >
          <span>{cardFeedback.message}</span>
          {typeof onDismissCardFeedback === "function" && (
            <button
              type="button"
              onClick={onDismissCardFeedback}
              aria-label="Dismiss notification"
              className="rounded-md p-1 opacity-75 hover:opacity-100"
            >
              <X size={15} />
            </button>
          )}
        </div>
      )}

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
              className="h-44 animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
            />
          ))}
        </div>
      ) : resumes.length === 0 ? (
        hasActiveSearch ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--text-primary)]">
              <Search size={22} />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
              No matching saved resumes
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
              No saved resume titles matched &ldquo;{searchQuery.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={onClearSearch}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
            >
              Clear Search
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)] px-6 py-12 text-center shadow-[var(--shadow-sm)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface-subtle)] text-[var(--text-primary)]">
              <FilePenLine size={22} />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
              No saved resume drafts yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-secondary)]">
              Start with a clean empty draft or import an existing PDF resume.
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
        )
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resumes.map((resume) => {
              const titleText = resume.title || "Untitled Resume";
              const isDeleting = deletingId === resume._id;
              const isDuplicating = duplicatingId === resume._id;
              const isDownloading = downloadingPdfId === resume._id;
              const isRenaming = renamingId === resume._id;
              const busyCard = isDeleting || isDuplicating || isDownloading || isRenaming || loadingResume;

              return (
                <article
                  key={resume._id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition hover:border-[var(--border-strong)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]"
                        >
                          <FileText size={16} />
                        </span>
                        <h2 className="min-w-0 truncate text-base font-semibold text-[var(--text-primary)]">
                          {titleText}
                        </h2>
                      </div>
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

                    <div className="mt-3 space-y-0.5 text-xs text-[var(--text-muted)]">
                      <p>Updated {formatDateLabel(resume.updatedAt)}</p>
                      {resume.createdAt && (
                        <p>Created {formatDateLabel(resume.createdAt)}</p>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 space-y-2 border-t border-[var(--border)] pt-4">
                    <button
                      type="button"
                      onClick={() => onOpenResume(resume._id)}
                      disabled={busyCard}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-3.5 py-2 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-50"
                    >
                      <FolderOpen size={15} />
                      Open Editor
                    </button>

                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRequestRename?.(resume)}
                        disabled={busyCard}
                        aria-label={`Rename ${titleText}`}
                        title="Rename"
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {isRenaming ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Pencil size={14} />
                        )}
                        <span className="sr-only sm:not-sr-only">Rename</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRequestDuplicate?.(resume)}
                        disabled={busyCard}
                        aria-label={`Duplicate ${titleText}`}
                        title="Duplicate"
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {isDuplicating ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Copy size={14} />
                        )}
                        <span className="sr-only sm:not-sr-only">Copy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onQuickDownloadPdf?.(resume)}
                        disabled={busyCard}
                        aria-label={`Download PDF for ${titleText}`}
                        title="Download PDF"
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
                      >
                        {isDownloading ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Download size={14} />
                        )}
                        <span className="sr-only sm:not-sr-only">PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onRequestDelete(resume)}
                        disabled={busyCard}
                        aria-label={`Delete ${titleText}`}
                        title="Delete"
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1.5 text-xs font-medium text-[var(--text-muted)] transition hover:border-red-500/30 hover:bg-[var(--error-soft)] hover:text-[var(--error)] disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                        <span className="sr-only sm:not-sr-only">Delete</span>
                      </button>
                    </div>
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
