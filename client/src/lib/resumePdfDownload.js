/**
 * Deep-clones a resume draft snapshot cleanly so mid-export edits never mutate
 * or leak into the exported document.
 */
export function cloneImmutableDraftSnapshot(draft) {
  if (!draft || typeof draft !== "object") return null;
  if (typeof structuredClone === "function") {
    return structuredClone(draft);
  }
  return JSON.parse(JSON.stringify(draft));
}

/**
 * Generates a safe cross-platform ".pdf" filename from the resume title or candidate name.
 */
export function buildSafePdfFilename(title, fullName) {
  const rawBase =
    typeof title === "string" && title.trim()
      ? title.trim()
      : typeof fullName === "string" && fullName.trim()
        ? fullName.trim()
        : "Resume";

  const withoutPdfSuffix = rawBase.replace(/\.pdf$/i, "");
  // Strip control characters and OS-disallowed filename symbols cleanly
  const cleaned = [...withoutPdfSuffix]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join("")
    .replace(/[<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/-+/g, "-")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 80)
    .replace(/^[._-]+|[._-]+$/g, "");

  return `${cleaned || "Resume"}.pdf`;
}

/**
 * Triggers a browser download from PDF bytes and always revokes temporary Object URLs.
 */
export function triggerPdfBlobDownload({
  bytes,
  filename,
  doc = typeof document !== "undefined" ? document : null,
  urlApi = typeof URL !== "undefined" ? URL : null,
  revokeDelayMs = 1000,
}) {
  if (!doc || !urlApi || typeof urlApi.createObjectURL !== "function") {
    throw new Error("Browser download APIs are unavailable in this environment.");
  }

  const blob = new Blob([bytes], { type: "application/pdf" });
  const objectUrl = urlApi.createObjectURL(blob);
  const anchor = doc.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";

  let appended = false;
  try {
    doc.body.appendChild(anchor);
    appended = true;
    anchor.click();
  } finally {
    if (appended && anchor.parentNode) {
      anchor.parentNode.removeChild(anchor);
    }
    if (typeof urlApi.revokeObjectURL === "function") {
      if (typeof setTimeout === "function" && revokeDelayMs > 0) {
        setTimeout(() => urlApi.revokeObjectURL(objectUrl), revokeDelayMs);
      } else {
        urlApi.revokeObjectURL(objectUrl);
      }
    }
  }
}

/**
 * Executes an isolated, cancellable, snapshot-based PDF export without modifying backend state.
 */
export async function exportResumeDraftToPdf({
  draft,
  isDirty = false,
  resumeId = null,
  getSessionEpoch = () => 0,
  getActiveResumeId = () => resumeId,
  isDisposed = () => false,
  generatePdfFn = null,
  downloadFn = triggerPdfBlobDownload,
} = {}) {
  const startEpoch = getSessionEpoch();
  const snapshot = cloneImmutableDraftSnapshot(draft);
  const isStaleOrCancelled = () =>
    Boolean(isDisposed()) ||
    getSessionEpoch() !== startEpoch ||
    (resumeId !== null && getActiveResumeId() !== resumeId);

  if (isStaleOrCancelled()) {
    return { status: "cancelled" };
  }

  const generate =
    typeof generatePdfFn === "function"
      ? generatePdfFn
      : (await import("./resumePdfExport.js")).generateResumePdfBytes;

  if (isStaleOrCancelled()) {
    return { status: "cancelled" };
  }

  const result = await generate(snapshot, {
    checkCancelled: isStaleOrCancelled,
  });

  if (isStaleOrCancelled()) {
    return { status: "cancelled" };
  }

  const filename = buildSafePdfFilename(
    snapshot?.title,
    snapshot?.personalInfo?.fullName
  );

  downloadFn({
    bytes: result.bytes,
    filename,
  });

  return {
    status: "success",
    filename,
    pageCount: result.pageCount,
    pageSpec: result.pageSpec,
    byteLength: result.bytes?.byteLength || 0,
    durationMs: result.durationMs,
    includedUnsavedChanges: Boolean(isDirty),
  };
}
