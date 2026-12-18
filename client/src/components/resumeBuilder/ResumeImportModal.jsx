import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  FileUp,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { copyTextToClipboard } from "../../lib/clipboard.js";
import {
  assignUnmappedBlockToDraft,
  evaluateImportReadiness,
  normalizeImportedDraftForReview,
  resolveImportIdempotencyKey,
  REVIEW_SECTION_TABS,
  validateImportPdfFile,
} from "../../lib/resumeImportState.js";
import {
  DEFAULT_SECTION_TITLES,
  RESUME_LIMITS,
} from "../../lib/resumeTemplateSchema.js";
import {
  createResume,
  previewResumeImport,
} from "../../services/resumeBuilderApi.js";
import PersonalInfoEditor from "./PersonalInfoEditor";
import SummaryEditor from "./SummaryEditor";
import TechnicalSkillsEditor from "./TechnicalSkillsEditor";
import RepeatableEntrySection from "./RepeatableEntrySection";
import SimpleEntryListEditor from "./SimpleEntryListEditor";
import CustomSectionsEditor from "./CustomSectionsEditor";

const ASSIGN_TARGET_OPTIONS = [
  { value: "summary", label: "Summary" },
  { value: "experience", label: "Experience" },
  { value: "projects", label: "Projects" },
  { value: "technicalSkills", label: "Technical Skills" },
  { value: "achievements", label: "Achievements" },
  { value: "customSections", label: "Custom Section" },
];

function ResumeImportModal({
  open,
  getSessionEpoch,
  returnFocusRef,
  onClose,
  onCreatedResume,
  onRefreshList,
}) {
  const titleId = useId();
  const fileInputRef = useRef(null);
  const closeBtnRef = useRef(null);
  const wasOpenRef = useRef(false);

  const previewAbortRef = useRef(null);
  const createAbortRef = useRef(null);
  const previewReqIdRef = useRef(0);
  const createInFlightRef = useRef(false);
  const idempotencyTrackerRef = useRef(null);

  const [step, setStep] = useState("upload"); // "upload" | "review"
  const [dragOver, setDragOver] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");

  const [reviewedDraft, setReviewedDraft] = useState(null);
  const [diagnostics, setDiagnostics] = useState(null);
  const [blockStates, setBlockStates] = useState({});
  const [assignTargets, setAssignTargets] = useState({});
  const [partialAcknowledged, setPartialAcknowledged] = useState(false);
  const [unmappedAcknowledged, setUnmappedAcknowledged] = useState(false);
  const [activeReviewTab, setActiveReviewTab] = useState("personalInfo");
  const [hasReviewedEdits, setHasReviewedEdits] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [uncertainCreate, setUncertainCreate] = useState(false);
  const [copiedId, setCopiedId] = useState("");

  const resetAllImportState = () => {
    previewReqIdRef.current += 1;
    previewAbortRef.current?.abort();
    createAbortRef.current?.abort();
    createInFlightRef.current = false;
    idempotencyTrackerRef.current = null;
    setStep("upload");
    setDragOver(false);
    setSelectedFile(null);
    setUploading(false);
    setUploadError("");
    setReviewedDraft(null);
    setDiagnostics(null);
    setBlockStates({});
    setAssignTargets({});
    setPartialAcknowledged(false);
    setUnmappedAcknowledged(false);
    setActiveReviewTab("personalInfo");
    setHasReviewedEdits(false);
    setConfirmDiscardOpen(false);
    setCreating(false);
    setCreateError("");
    setUncertainCreate(false);
    setCopiedId("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const closeModalAndReset = () => {
    resetAllImportState();
    onClose();
  };

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      closeBtnRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      previewReqIdRef.current += 1;
      previewAbortRef.current?.abort();
      createAbortRef.current?.abort();
      returnFocusRef?.current?.focus();
    }
  }, [open, returnFocusRef]);

  useEffect(() => {
    const pAbort = previewAbortRef;
    const cAbort = createAbortRef;
    return () => {
      pAbort.current?.abort();
      cAbort.current?.abort();
    };
  }, []);

  const attemptClose = () => {
    if (creating) return;
    if (step === "review" && hasReviewedEdits && !confirmDiscardOpen) {
      setConfirmDiscardOpen(true);
      return;
    }
    closeModalAndReset();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (confirmDiscardOpen) {
          setConfirmDiscardOpen(false);
        } else {
          attemptClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const readiness = useMemo(() => {
    if (!reviewedDraft) return null;
    return evaluateImportReadiness({
      reviewedDraft,
      diagnostics,
      blockStates,
      partialAcknowledged,
      unmappedAcknowledged,
    });
  }, [
    reviewedDraft,
    diagnostics,
    blockStates,
    partialAcknowledged,
    unmappedAcknowledged,
  ]);

  if (!open) return null;

  const handleFileChosen = (file) => {
    previewReqIdRef.current += 1;
    previewAbortRef.current?.abort();
    setUploading(false);
    const check = validateImportPdfFile(file);
    if (!check.valid) {
      setSelectedFile(null);
      setUploadError(check.message);
      return;
    }
    setSelectedFile(file);
    setUploadError("");
  };

  const handleUploadPreview = async () => {
    if (uploading || !selectedFile) return;
    const check = validateImportPdfFile(selectedFile);
    if (!check.valid) {
      setUploadError(check.message);
      return;
    }

    const startedEpoch = getSessionEpoch();
    const reqId = ++previewReqIdRef.current;
    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;

    setUploading(true);
    setUploadError("");

    try {
      const data = await previewResumeImport(selectedFile, {
        signal: controller.signal,
      });

      if (reqId !== previewReqIdRef.current || startedEpoch !== getSessionEpoch()) {
        return;
      }

      const normDraft = normalizeImportedDraftForReview(data.proposedDraft);
      setReviewedDraft(normDraft);
      setDiagnostics(data.diagnostics || {});
      setBlockStates({});
      setAssignTargets({});
      setPartialAcknowledged(false);
      setUnmappedAcknowledged(false);
      setHasReviewedEdits(false);
      setCreateError("");
      setUncertainCreate(false);
      idempotencyTrackerRef.current = null;
      setActiveReviewTab("personalInfo");
      setStep("review");
      setUploading(false);
    } catch (err) {
      if (
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        reqId !== previewReqIdRef.current ||
        startedEpoch !== getSessionEpoch()
      ) {
        return;
      }
      setUploading(false);
      setUploadError(
        err?.response?.data?.message ||
          err?.message ||
          "Failed to extract resume PDF. Please check the file and try again."
      );
    }
  };

  const updateReviewedDraft = (updater) => {
    setHasReviewedEdits(true);
    setCreateError("");
    setUncertainCreate(false);
    setReviewedDraft((prev) => {
      if (!prev) return prev;
      return typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
    });
  };

  const handleAssignUnmapped = (block) => {
    const target = assignTargets[block.id] || "summary";
    updateReviewedDraft((prev) => assignUnmappedBlockToDraft(prev, block.text, target));
    setBlockStates((prev) => ({ ...prev, [block.id]: "assigned" }));
  };

  const handleDiscardUnmapped = (blockId) => {
    setHasReviewedEdits(true);
    setBlockStates((prev) => ({ ...prev, [blockId]: "discarded" }));
  };

  const handleCopyText = async (id, text) => {
    const res = await copyTextToClipboard(text);
    if (res.ok) {
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((p) => (p === id ? "" : p));
      }, 2000);
    }
  };

  const handleConfirmCreate = async () => {
    if (createInFlightRef.current || !readiness?.canCreate) return;

    const startedEpoch = getSessionEpoch();
    const { key, payloadHash } = resolveImportIdempotencyKey(
      readiness.payload,
      idempotencyTrackerRef.current
    );
    idempotencyTrackerRef.current = { key, payloadHash };

    createInFlightRef.current = true;
    createAbortRef.current?.abort();
    const controller = new AbortController();
    createAbortRef.current = controller;

    setCreating(true);
    setCreateError("");
    setUncertainCreate(false);

    try {
      const data = await createResume(readiness.payload, {
        signal: controller.signal,
        idempotencyKey: key,
      });

      if (startedEpoch !== getSessionEpoch()) return;

      if (!data?.resume?._id) {
        throw new Error("Server returned an unexpected response while creating resume.");
      }

      const createdDoc = data.resume;
      resetAllImportState();
      onCreatedResume(createdDoc);
    } catch (err) {
      if (
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        startedEpoch !== getSessionEpoch()
      ) {
        return;
      }

      const status = err?.response?.status;
      if (status === 400 || status === 409 || status === 413) {
        setCreateError(
          err?.response?.data?.message ||
            "Reviewed resume failed server validation. Resolve highlighted items and try again."
        );
        setUncertainCreate(false);
      } else {
        setCreateError(
          "Could not confirm whether the resume was saved due to a network or server error. Click 'Retry Safe Creation' (reuses the same operation key to prevent duplicates) or check Saved Resumes."
        );
        setUncertainCreate(true);
      }
    } finally {
      createInFlightRef.current = false;
      setCreating(false);
    }
  };

  const validationErrors = readiness?.validation?.errors || {};

  const getTabErrorCount = (tabKey) =>
    Object.keys(validationErrors).filter(
      (p) => p === tabKey || p.startsWith(`${tabKey}.`)
    ).length;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 backdrop-blur-xs sm:p-4"
        role="presentation"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className="flex max-h-[calc(100dvh-1rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-h-[calc(100dvh-2rem)]"
        >
          {/* Pinned Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                <FileUp size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 id={titleId} className="truncate text-base font-semibold">
                  Import Existing Resume (PDF)
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Deterministic text extraction into CareerAI&apos;s single-column ATS template.
                </p>
              </div>
            </div>

            <button
              ref={closeBtnRef}
              type="button"
              onClick={attemptClose}
              disabled={creating}
              aria-label="Close resume import modal"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-50"
            >
              <X size={16} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
            {step === "upload" ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs leading-5 text-[var(--text-secondary)]">
                  <div className="flex items-start gap-2">
                    <Info size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <div className="space-y-1">
                      <p className="font-semibold text-[var(--text-primary)]">
                        How PDF Import &amp; Privacy Work
                      </p>
                      <p>
                        Supports text-based PDFs up to 5 MB (OCR for scanned images and DOCX files are not enabled). Uploading parses your PDF temporarily on CareerAI&apos;s server without calling external AI providers and deletes the file immediately.
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Nothing is saved to MongoDB until you review the extracted fields and click Create Resume.
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const file = e.dataTransfer?.files?.[0];
                    if (file) handleFileChosen(file);
                  }}
                  className={`rounded-2xl border-2 border-dashed p-6 text-center transition sm:p-8 ${
                    dragOver
                      ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-strong)] bg-[var(--surface-subtle)]"
                  }`}
                >
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]">
                    <Upload size={22} aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                    {selectedFile ? selectedFile.name : "Drop your PDF resume here"}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    {selectedFile
                      ? `${Math.max(1, Math.round(selectedFile.size / 1024))} KB · Ready to extract`
                      : "Text-based PDF only · Max 5 MB"}
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    aria-label="Choose PDF resume file"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleFileChosen(f);
                    }}
                  />

                  <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                      className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                    >
                      {selectedFile ? "Choose Different PDF" : "Select PDF File"}
                    </button>

                    {selectedFile && (
                      <button
                        type="button"
                        onClick={handleUploadPreview}
                        disabled={uploading}
                        className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-2 text-xs font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] disabled:opacity-60"
                      >
                        {uploading ? (
                          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                        ) : (
                          <FileText size={14} aria-hidden="true" />
                        )}
                        {uploading ? "Extracting Resume..." : "Extract & Review"}
                      </button>
                    )}
                  </div>
                </div>

                {uploadError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3.5 text-xs text-[var(--error)] sm:text-sm"
                  >
                    <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>
            ) : (
              reviewedDraft && (
                <div className="space-y-4">
                  {/* Top Review Status + Title Input */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor="import-resume-title"
                        className="block text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"
                      >
                        New Resume Title
                      </label>
                      <input
                        id="import-resume-title"
                        type="text"
                        maxLength={RESUME_LIMITS.title}
                        value={reviewedDraft.title || ""}
                        onChange={(e) =>
                          updateReviewedDraft({ title: e.target.value })
                        }
                        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setStep("upload");
                        setUploadError("");
                        setCreateError("");
                      }}
                      disabled={creating}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      Upload Another PDF
                    </button>
                  </div>

                  {/* Extraction Completeness & Source Accounting */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                      <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                        {diagnostics?.extractionStatus === "partial" ? (
                          <AlertTriangle size={14} className="text-[var(--warning)]" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={14} className="text-[var(--success)]" aria-hidden="true" />
                        )}
                        <span>
                          Extraction:{" "}
                          {diagnostics?.extractionStatus === "partial"
                            ? "Partial Extraction"
                            : "Complete"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                        Pages readable: {diagnostics?.sourceMetadata?.readablePages ?? 1} /{" "}
                        {diagnostics?.sourceMetadata?.totalPages ?? 1} · Blocks mapped:{" "}
                        {diagnostics?.sourceAccounting?.mappedCount ?? 0} /{" "}
                        {diagnostics?.sourceAccounting?.totalExtractedBlocks ?? 0}
                      </p>
                      {diagnostics?.sourceMetadata?.multiColumnApplied && (
                        <p className="mt-1 text-[11px] text-[var(--warning)]">
                          Two-column layout detected (best-effort reading order applied — verify sections carefully).
                        </p>
                      )}
                    </div>

                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                      <p className="font-semibold text-[var(--text-primary)]">
                        Review Summary
                      </p>
                      <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                        Ambiguous / review hints:{" "}
                        {(diagnostics?.fieldsRequiringReview?.length || 0) +
                          (diagnostics?.ambiguousAssociations?.length || 0)}{" "}
                        · Unmapped pending: {readiness?.unresolvedUnmapped?.length || 0} ·
                        Validation issues: {Object.keys(validationErrors).length}
                      </p>
                      {diagnostics?.missingOptionalFields?.length > 0 && (
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          Optional info not found: {diagnostics.missingOptionalFields.join(", ")}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Partial Extraction Acknowledgement */}
                  {readiness?.isPartial && (
                    <div
                      role="alert"
                      className="space-y-2 rounded-xl border border-amber-500/35 bg-[var(--warning-soft)] p-3.5 text-xs text-[var(--warning)]"
                    >
                      <p className="font-semibold">
                        Some pages or geometry could not be fully extracted:
                      </p>
                      <ul className="list-disc space-y-0.5 pl-4">
                        {(diagnostics?.sourceMetadata?.unreadablePages || []).map((p) => (
                          <li key={p.page}>
                            Page {p.page}: {p.reason}
                          </li>
                        ))}
                        {diagnostics?.sourceMetadata?.geometryUnverifiedPages?.length > 0 && (
                          <li>
                            Pages{" "}
                            {diagnostics.sourceMetadata.geometryUnverifiedPages.join(", ")}:
                            extracted as plain text beyond coordinate scan limit.
                          </li>
                        )}
                      </ul>
                      <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={partialAcknowledged}
                          onChange={(e) => setPartialAcknowledged(e.target.checked)}
                          className="h-4 w-4 accent-[var(--accent)]"
                        />
                        <span>
                          I acknowledge partial extraction and have reviewed the imported content.
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Non-blocking PDF Export Script Warnings */}
                  {readiness?.exportWarnings?.length > 0 && (
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
                      <div className="flex items-center gap-1.5 font-semibold text-[var(--warning)]">
                        <ShieldAlert size={14} aria-hidden="true" />
                        <span>
                          Future PDF Export Script Warnings ({readiness.exportWarnings.length}) — Saving is still allowed
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                        Some extracted characters (e.g., &quot;{readiness.exportWarnings[0].char}&quot; —{" "}
                        {readiness.exportWarnings[0].script}) are preserved safely in your saved resume, but will require editing before downloading a PDF.
                      </p>
                    </div>
                  )}

                  {/* Live Validation Issues */}
                  {!readiness?.validation?.valid && (
                    <div
                      role="alert"
                      className="rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3 text-xs text-[var(--error)]"
                    >
                      <p className="font-semibold">
                        Resolve {Object.keys(validationErrors).length} validation issue(s) before creating resume:
                      </p>
                      <p className="mt-1">{readiness.validation.firstErrorMessage}</p>
                    </div>
                  )}

                  {/* Ambiguous Associations / Unassociated Links */}
                  {(diagnostics?.fieldsRequiringReview?.length > 0 ||
                    diagnostics?.unassociatedLinks?.length > 0) && (
                    <details className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                      <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
                        Fields &amp; Links Flagged for Review (
                        {(diagnostics.fieldsRequiringReview?.length || 0) +
                          (diagnostics.unassociatedLinks?.length || 0)}
                        )
                      </summary>
                      <div className="mt-2.5 space-y-2 text-[11px] text-[var(--text-secondary)]">
                        {(diagnostics.fieldsRequiringReview || []).map((f, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
                          >
                            <span className="font-semibold text-[var(--text-primary)]">
                              Page {f.page} ({f.sectionKey}):
                            </span>{" "}
                            {f.reason}
                            {f.sourceExcerpt && (
                              <span className="block text-[var(--text-muted)]">
                                Source: {f.sourceExcerpt}
                              </span>
                            )}
                          </div>
                        ))}
                        {(diagnostics.unassociatedLinks || []).map((lnk, idx) => (
                          <div
                            key={`ulnk_${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
                          >
                            <span className="min-w-0 truncate">
                              Unlinked {lnk.kind}: {lnk.url}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyText(`lnk_${idx}`, lnk.url)}
                              className="inline-flex items-center gap-1 rounded border border-[var(--border)] px-2 py-0.5 text-[10px] hover:bg-[var(--surface-hover)]"
                            >
                              {copiedId === `lnk_${idx}` ? <Check size={11} /> : <Copy size={11} />}
                              {copiedId === `lnk_${idx}` ? "Copied" : "Copy URL"}
                            </button>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}

                  {/* Unmapped Content Review + Assign / Copy / Discard */}
                  {diagnostics?.unmappedBlocks?.length > 0 && (
                    <div className="space-y-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[var(--text-primary)]">
                          Unmapped Source Content ({readiness?.unresolvedUnmapped?.length || 0} pending)
                        </p>
                      </div>

                      <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                        {diagnostics.unmappedBlocks.map((blk) => {
                          const st = blockStates[blk.id] || "pending";
                          return (
                            <div
                              key={blk.id}
                              className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="text-[10px] font-medium text-[var(--text-muted)]">
                                    Page {blk.page} · {blk.reason}
                                  </span>
                                  <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-[var(--text-primary)]">
                                    {blk.text}
                                  </p>
                                </div>
                                {st !== "pending" && (
                                  <span className="shrink-0 rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-semibold uppercase text-[var(--text-muted)]">
                                    {st}
                                  </span>
                                )}
                              </div>

                              {st === "pending" && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <select
                                    aria-label={`Target section for block ${blk.id}`}
                                    value={assignTargets[blk.id] || "summary"}
                                    onChange={(e) =>
                                      setAssignTargets((prev) => ({
                                        ...prev,
                                        [blk.id]: e.target.value,
                                      }))
                                    }
                                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-[11px] text-[var(--text-primary)]"
                                  >
                                    {ASSIGN_TARGET_OPTIONS.map((opt) => (
                                      <option key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </option>
                                    ))}
                                  </select>

                                  <button
                                    type="button"
                                    onClick={() => handleAssignUnmapped(blk)}
                                    className="rounded-lg bg-[var(--cta-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)]"
                                  >
                                    Assign
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(blk.id, blk.text)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                                  >
                                    {copiedId === blk.id ? <Check size={11} /> : <Copy size={11} />}
                                    {copiedId === blk.id ? "Copied" : "Copy"}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDiscardUnmapped(blk.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/25 px-2.5 py-1 text-[11px] text-[var(--error)] hover:bg-[var(--error-soft)]"
                                  >
                                    <Trash2 size={11} aria-hidden="true" />
                                    Discard
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {readiness?.unresolvedUnmapped?.length > 0 && (
                        <label className="flex cursor-pointer items-center gap-2 pt-1 font-medium text-[var(--text-primary)]">
                          <input
                            type="checkbox"
                            checked={unmappedAcknowledged}
                            onChange={(e) => setUnmappedAcknowledged(e.target.checked)}
                            className="h-4 w-4 accent-[var(--accent)]"
                          />
                          <span>
                            I acknowledge these {readiness.unresolvedUnmapped.length} unmapped block(s) will not be imported unless assigned.
                          </span>
                        </label>
                      )}
                    </div>
                  )}

                  {/* Reused Section Editor Tabs (Strictly NO AI improvement triggers inside import review) */}
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2.5">
                      {REVIEW_SECTION_TABS.map((tab) => {
                        const errCount = getTabErrorCount(tab.key);
                        const active = activeReviewTab === tab.key;
                        return (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setActiveReviewTab(tab.key)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                              active
                                ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                                : "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <span>{tab.label}</span>
                            {errCount > 0 && (
                              <span className="rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-400">
                                {errCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                      {activeReviewTab === "personalInfo" && (
                        <PersonalInfoEditor
                          personalInfo={reviewedDraft.personalInfo}
                          errors={validationErrors}
                          onChange={(nextPi) =>
                            updateReviewedDraft({ personalInfo: nextPi })
                          }
                        />
                      )}

                      {activeReviewTab === "summary" && (
                        <SummaryEditor
                          sectionTitle={DEFAULT_SECTION_TITLES.summary}
                          value={reviewedDraft.summary}
                          error={validationErrors.summary}
                          isHidden={false}
                          onChange={(val) => updateReviewedDraft({ summary: val })}
                        />
                      )}

                      {activeReviewTab === "technicalSkills" && (
                        <TechnicalSkillsEditor
                          sectionTitle={DEFAULT_SECTION_TITLES.technicalSkills}
                          groups={reviewedDraft.technicalSkills}
                          isHidden={false}
                          errors={validationErrors}
                          onChange={(nextGroups) =>
                            updateReviewedDraft({ technicalSkills: nextGroups })
                          }
                        />
                      )}

                      {["education", "experience", "projects", "certifications"].includes(
                        activeReviewTab
                      ) && (
                        <RepeatableEntrySection
                          sectionKey={activeReviewTab}
                          sectionTitle={DEFAULT_SECTION_TITLES[activeReviewTab]}
                          entries={reviewedDraft[activeReviewTab]}
                          isHidden={false}
                          errors={validationErrors}
                          onChange={(nextEntries) =>
                            updateReviewedDraft({ [activeReviewTab]: nextEntries })
                          }
                        />
                      )}

                      {["achievements", "languages"].includes(activeReviewTab) && (
                        <SimpleEntryListEditor
                          sectionKey={activeReviewTab}
                          sectionTitle={DEFAULT_SECTION_TITLES[activeReviewTab]}
                          entries={reviewedDraft[activeReviewTab]}
                          isHidden={false}
                          errors={validationErrors}
                          onChange={(nextEntries) =>
                            updateReviewedDraft({ [activeReviewTab]: nextEntries })
                          }
                        />
                      )}

                      {activeReviewTab === "customSections" && (
                        <div className="space-y-4">
                          {(reviewedDraft.customSections || []).length === 0 ? (
                            <p className="text-xs text-[var(--text-muted)]">
                              No custom sections detected in this PDF. You can add custom sections after creating the resume, or assign unmapped text blocks to &quot;Custom Section&quot; above.
                            </p>
                          ) : (
                            reviewedDraft.customSections.map((sec, sIdx) => (
                              <CustomSectionsEditor
                                key={sec.id}
                                section={sec}
                                sectionIndex={sIdx}
                                isHidden={false}
                                errors={validationErrors}
                                onChangeSection={(updatedSec) =>
                                  updateReviewedDraft((prev) => ({
                                    ...prev,
                                    customSections: prev.customSections.map((s) =>
                                      s.id === updatedSec.id ? updatedSec : s
                                    ),
                                  }))
                                }
                                onDeleteSection={() =>
                                  updateReviewedDraft((prev) => ({
                                    ...prev,
                                    customSections: prev.customSections.filter(
                                      (s) => s.id !== sec.id
                                    ),
                                    sectionMeta: {
                                      ...prev.sectionMeta,
                                      order: (prev.sectionMeta?.order || []).filter(
                                        (k) => k !== sec.id
                                      ),
                                    },
                                  }))
                                }
                              />
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {createError && (
                    <div
                      role="alert"
                      className="space-y-2 rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3.5 text-xs text-[var(--error)]"
                    >
                      <p>{createError}</p>
                      {uncertainCreate && typeof onRefreshList === "function" && (
                        <button
                          type="button"
                          onClick={async () => {
                            await onRefreshList();
                            closeModalAndReset();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-[var(--surface)] px-3 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        >
                          <RefreshCw size={12} aria-hidden="true" />
                          Check Saved Resumes List
                        </button>
                      )}
                    </div>
                  )}

                  {confirmDiscardOpen && (
                    <div
                      role="alertdialog"
                      aria-label="Confirm discard imported review"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-[var(--warning-soft)] p-3 text-xs"
                    >
                      <span className="font-medium text-[var(--text-primary)]">
                        Discard your reviewed imported resume without saving?
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDiscardOpen(false)}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1 font-medium text-[var(--text-primary)]"
                        >
                          Keep Reviewing
                        </button>
                        <button
                          type="button"
                          onClick={closeModalAndReset}
                          className="rounded-lg bg-red-600 px-3 py-1 font-medium text-white hover:bg-red-700"
                        >
                          Discard &amp; Close
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </div>

          {/* Pinned Footer */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-6">
            <span className="text-[11px] text-[var(--text-muted)]">
              {step === "upload"
                ? "Deterministic import only · No external AI calls"
                : "Always creates a new draft without overwriting existing resumes"}
            </span>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={attemptClose}
                disabled={creating}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                Cancel
              </button>

              {step === "review" && (
                <button
                  type="button"
                  onClick={handleConfirmCreate}
                  disabled={creating || !readiness?.canCreate}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-2 text-xs font-medium text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-55 sm:text-sm"
                >
                  {creating ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Check size={14} aria-hidden="true" />
                  )}
                  {creating
                    ? "Creating Resume..."
                    : uncertainCreate
                      ? "Retry Safe Creation"
                      : "Create Resume"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export default ResumeImportModal;
