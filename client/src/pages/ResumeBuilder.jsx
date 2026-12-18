import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { ArrowLeft, ArrowRight, Loader2, RotateCcw, Sparkles, X } from "lucide-react";

import { getAuthToken, subscribeAuthSessionChange } from "../services/api";
import { useResumeSession } from "../context/ResumeContext";
import {
  createResume,
  deleteResumeById,
  getResumeById,
  listResumes,
  updateResumeById,
} from "../services/resumeBuilderApi";
import {
  applyFormattingPreset,
  createDefaultTemplateSettings,
  createEntryId,
  DEFAULT_SECTION_TITLES,
  RESUME_LIMITS,
} from "../lib/resumeTemplateSchema";
import {
  inferSectionFromServerError,
  validateResumeDraft,
} from "../lib/resumeBuilderValidation";
import {
  buildResumePatchPayload,
  createInitialEditorState,
  deepClone,
  isDraftDirty,
  reconcileSaveSuccess,
  resumeEditorReducer,
} from "../lib/resumeEditorState";

import { exportResumeDraftToPdf } from "../lib/resumePdfDownload";
import {
  applyAiSuggestionToDraft,
  buildOptionalEntryContext,
  requestFieldImprovement,
  resolveTargetFieldValue,
  undoAiSuggestionInDraft,
} from "../lib/resumeAiImprove";

import ResumeDraftList from "../components/resumeBuilder/ResumeDraftList";
import ResumeImportModal from "../components/resumeBuilder/ResumeImportModal";
import AiImproveModal from "../components/resumeBuilder/AiImproveModal";
import ResumeEditorToolbar from "../components/resumeBuilder/ResumeEditorToolbar";
import ResumeSectionNav from "../components/resumeBuilder/ResumeSectionNav";
import PersonalInfoEditor from "../components/resumeBuilder/PersonalInfoEditor";
import SummaryEditor from "../components/resumeBuilder/SummaryEditor";
import TechnicalSkillsEditor from "../components/resumeBuilder/TechnicalSkillsEditor";
import RepeatableEntrySection from "../components/resumeBuilder/RepeatableEntrySection";
import SimpleEntryListEditor from "../components/resumeBuilder/SimpleEntryListEditor";
import CustomSectionsEditor from "../components/resumeBuilder/CustomSectionsEditor";
import SectionSettingsModal from "../components/resumeBuilder/SectionSettingsModal";
import DesignSettingsDrawer from "../components/resumeBuilder/DesignSettingsDrawer";
import ResumeAnalysisDrawer from "../components/resumeBuilder/ResumeAnalysisDrawer";
import {
  analyzeBuilderJobMatchPdf,
  analyzeBuilderResumePdf,
  computeAssessmentDraftFingerprint,
  computeJobDescriptionFingerprint,
  createPdfByteCache,
  getAssessmentFreshness,
  getLocalDateKey,
  getOrBuildAssessmentPdf,
  requestBuilderJobMatchFeedback,
  requestBuilderResumeFeedback,
} from "../lib/resumeBuilderAssessment";
import ResumePreviewPanel from "../components/resumePreview/ResumePreviewPanel";
import {
  ConfirmDeleteModal,
  RevisionConflictModal,
  UnsavedChangesDialog,
} from "../components/resumeBuilder/EditorDialogs";

function ResumeBuilder() {
  const [state, dispatch] = useReducer(
    resumeEditorReducer,
    undefined,
    createInitialEditorState
  );
  const { sessionEpoch, getSessionEpoch, registerAbortCallback } = useResumeSession();
  const [importModalOpen, setImportModalOpen] = useState(false);
  const importButtonRef = useRef(null);

  const [sectionManagerOpen, setSectionManagerOpen] = useState(false);
  const [designDrawerOpen, setDesignDrawerOpen] = useState(false);
  const [analysisDrawerOpen, setAnalysisDrawerOpen] = useState(false);
  const analyzeButtonRef = useRef(null);
  const [assessmentsByResumeId, setAssessmentsByResumeId] = useState({});
  const [jdTextByResumeId, setJdTextByResumeId] = useState({});
  const [resumeAnalysisStatus, setResumeAnalysisStatus] = useState({
    loading: false,
    error: "",
  });
  const [jobMatchStatus, setJobMatchStatus] = useState({
    loading: false,
    error: "",
  });
  const pdfByteCacheRef = useRef(null);
  if (!pdfByteCacheRef.current) {
    pdfByteCacheRef.current = createPdfByteCache();
  }
  const resumeAnalysisAbortRef = useRef(null);
  const jobMatchAbortRef = useRef(null);
  const resumeAiFbAbortRef = useRef(null);
  const jobMatchAiFbAbortRef = useRef(null);
  const resumeAnalysisReqIdRef = useRef(0);
  const jobMatchReqIdRef = useRef(0);
  const resumeAiFbReqIdRef = useRef(0);
  const jobMatchAiFbReqIdRef = useRef(0);
  const [designUndoSnapshot, setDesignUndoSnapshot] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [returnToListPending, setReturnToListPending] = useState(false);
  const [pendingNavError, setPendingNavError] = useState("");
  const [reloadingConflict, setReloadingConflict] = useState(false);
  const [viewPreference, setViewPreference] = useState("auto");
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfFeedback, setPdfFeedback] = useState(null);
  const [aiModal, setAiModal] = useState({
    open: false,
    target: null,
    originalSnapshot: "",
    selectedAction: "improve_wording",
    includeContext: false,
    loading: false,
    error: "",
    suggestion: null,
  });
  const [aiUndoRecord, setAiUndoRecord] = useState(null);
  const [aiUndoError, setAiUndoError] = useState("");
  const [workspaceWidth, setWorkspaceWidth] = useState(() =>
    typeof window !== "undefined" ? Math.max(320, window.innerWidth - 320) : 1120
  );
  const workspaceRef = useRef(null);
  const designButtonRef = useRef(null);

  // Synchronous request/concurrency guards
  const savingInFlightRef = useRef(false);
  const creatingInFlightRef = useRef(false);
  const deletingInFlightRef = useRef(false);
  const exportingInFlightRef = useRef(false);
  const disposedRef = useRef(false);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
    };
  }, []);

  const activeResumeIdRef = useRef(null);
  const listRequestIdRef = useRef(0);
  const openRequestIdRef = useRef(0);
  const saveRequestIdRef = useRef(0);

  const listAbortRef = useRef(null);
  const openAbortRef = useRef(null);
  const saveAbortRef = useRef(null);
  const deleteAbortRef = useRef(null);
  const aiAbortRef = useRef(null);
  const aiRequestIdRef = useRef(0);
  const aiInFlightRef = useRef(false);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el) return undefined;

    const measure = () => {
      if (el.clientWidth > 0) setWorkspaceWidth(el.clientWidth);
    };
    measure();

    const observer =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => measure())
        : null;
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [state.mode]);

  const dirty =
    state.mode === "editor" && isDraftDirty(state.savedResume, state.draft);

  const abortAllRequests = useCallback(() => {
    listAbortRef.current?.abort();
    openAbortRef.current?.abort();
    saveAbortRef.current?.abort();
    deleteAbortRef.current?.abort();
    aiAbortRef.current?.abort();
    aiRequestIdRef.current += 1;
    aiInFlightRef.current = false;
    listAbortRef.current = null;
    openAbortRef.current = null;
    saveAbortRef.current = null;
    deleteAbortRef.current = null;
    aiAbortRef.current = null;
    savingInFlightRef.current = false;
    creatingInFlightRef.current = false;
    deletingInFlightRef.current = false;
  }, []);

  const closeAiImproveModal = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiRequestIdRef.current += 1;
    aiInFlightRef.current = false;
    setAiModal({
      open: false,
      target: null,
      originalSnapshot: "",
      selectedAction: "improve_wording",
      includeContext: false,
      loading: false,
      error: "",
      suggestion: null,
    });
  }, []);

  const resetWorkspaceForSession = useCallback(() => {
    abortAllRequests();
    activeResumeIdRef.current = null;
    listRequestIdRef.current += 1;
    openRequestIdRef.current += 1;
    saveRequestIdRef.current += 1;
    setSectionManagerOpen(false);
    setDesignDrawerOpen(false);
    setDesignUndoSnapshot(null);
    setPdfFeedback(null);
    setExportingPdf(false);
    exportingInFlightRef.current = false;
    setAiUndoRecord(null);
    setAiUndoError("");
    closeAiImproveModal();
    setConfirmTarget(null);
    setReturnToListPending(false);
    setPendingNavError("");
    dispatch({ type: "RESET_SESSION" });
  }, [abortAllRequests, closeAiImproveModal]);

  useEffect(() => {
    const unregisterAbort = registerAbortCallback(resetWorkspaceForSession);
    const unsubscribeAuth = subscribeAuthSessionChange((detail) => {
      if (
        detail?.reason === "logout" ||
        detail?.reason === "session_expired" ||
        detail?.reason === "account_switched"
      ) {
        resetWorkspaceForSession();
      }
    });
    return () => {
      unregisterAbort();
      unsubscribeAuth();
      abortAllRequests();
    };
  }, [registerAbortCallback, resetWorkspaceForSession, abortAllRequests]);

  const fetchSavedResumes = useCallback(
    async ({ page = 1, append = false, silent = false } = {}) => {
      const epoch = getSessionEpoch();
      const reqId = ++listRequestIdRef.current;
      listAbortRef.current?.abort();
      const controller = new AbortController();
      listAbortRef.current = controller;

      if (!silent) {
        dispatch({ type: "LIST_START", append });
      }

      try {
        const data = await listResumes({
          page,
          limit: 20,
          signal: controller.signal,
        });
        if (epoch !== getSessionEpoch() || reqId !== listRequestIdRef.current) {
          return;
        }
        dispatch({
          type: "LIST_SUCCESS",
          resumes: data.resumes || [],
          pagination: data.pagination,
          append,
        });
      } catch (err) {
        if (
          err?.code === "ERR_CANCELED" ||
          epoch !== getSessionEpoch() ||
          reqId !== listRequestIdRef.current
        ) {
          return;
        }
        if (!silent) {
          dispatch({
            type: "LIST_ERROR",
            error:
              err.response?.data?.message ||
              "Could not load your saved resumes. Please try again.",
          });
        }
      }
    },
    [getSessionEpoch]
  );

  useEffect(() => {
    fetchSavedResumes({ page: 1, append: false });
  }, [fetchSavedResumes]);

  // Unconditional React Router v7 navigation blocker; allows logout / session expiry cleanly
  const shouldBlockRoute = useCallback(
    ({ currentLocation, nextLocation }) => {
      if (!dirty) return false;
      if (!getAuthToken() || nextLocation.pathname === "/login") return false;
      return currentLocation.pathname !== nextLocation.pathname;
    },
    [dirty]
  );
  const blocker = useBlocker(shouldBlockRoute);

  // Browser tab close / reload guard when dirty edits exist
  useEffect(() => {
    if (!dirty) return undefined;
    const handleBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  const handleCreateDraft = async () => {
    if (creatingInFlightRef.current || state.loadingResume) return;
    creatingInFlightRef.current = true;
    const epoch = getSessionEpoch();
    const reqId = ++openRequestIdRef.current;
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;

    dispatch({ type: "CREATE_START" });
    try {
      const data = await createResume({}, { signal: controller.signal });
      if (epoch !== getSessionEpoch() || reqId !== openRequestIdRef.current) {
        return;
      }
      activeResumeIdRef.current = data.resume?._id || null;
      setDesignDrawerOpen(false);
      setDesignUndoSnapshot(null);
      dispatch({ type: "OPEN_SUCCESS", resume: data.resume });
      fetchSavedResumes({ page: 1, append: false, silent: true });
    } catch (err) {
      if (
        err?.code === "ERR_CANCELED" ||
        epoch !== getSessionEpoch() ||
        reqId !== openRequestIdRef.current
      ) {
        return;
      }
      dispatch({
        type: "CREATE_ERROR",
        error: err.response?.data?.message || "Failed to create empty draft.",
      });
    } finally {
      creatingInFlightRef.current = false;
    }
  };

  const handleOpenResume = async (resumeId) => {
    if (!resumeId || creatingInFlightRef.current) return;
    const epoch = getSessionEpoch();
    const reqId = ++openRequestIdRef.current;
    activeResumeIdRef.current = resumeId;
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;

    dispatch({ type: "OPEN_START" });
    try {
      const data = await getResumeById(resumeId, { signal: controller.signal });
      if (
        epoch !== getSessionEpoch() ||
        reqId !== openRequestIdRef.current ||
        activeResumeIdRef.current !== resumeId
      ) {
        return;
      }
      setDesignDrawerOpen(false);
      setDesignUndoSnapshot(null);
      setPdfFeedback(null);
      setAiUndoRecord(null);
      setAiUndoError("");
      closeAiImproveModal();
      dispatch({ type: "OPEN_SUCCESS", resume: data.resume });
    } catch (err) {
      if (
        err?.code === "ERR_CANCELED" ||
        epoch !== getSessionEpoch() ||
        reqId !== openRequestIdRef.current
      ) {
        return;
      }
      activeResumeIdRef.current = null;
      dispatch({
        type: "OPEN_ERROR",
        error: err.response?.data?.message || "Failed to open selected resume.",
      });
    }
  };

  const handleDeleteDraftConfirm = async () => {
    const resume = confirmTarget?.resume;
    if (!resume?._id || deletingInFlightRef.current) return;
    deletingInFlightRef.current = true;
    const epoch = getSessionEpoch();
    deleteAbortRef.current?.abort();
    const controller = new AbortController();
    deleteAbortRef.current = controller;

    dispatch({ type: "DELETE_START", resumeId: resume._id });
    try {
      await deleteResumeById(resume._id, { signal: controller.signal });
      if (epoch !== getSessionEpoch()) return;
      dispatch({ type: "DELETE_SUCCESS", resumeId: resume._id });
      setConfirmTarget(null);
      fetchSavedResumes({ page: 1, append: false, silent: true });
    } catch (err) {
      if (err?.code === "ERR_CANCELED" || epoch !== getSessionEpoch()) return;
      dispatch({
        type: "DELETE_ERROR",
        error: err.response?.data?.message || "Failed to delete draft.",
      });
      setConfirmTarget(null);
    } finally {
      deletingInFlightRef.current = false;
    }
  };

  const performSave = useCallback(async () => {
    if (savingInFlightRef.current) {
      return { ok: false, reason: "in_flight" };
    }

    const currentState = stateRef.current;
    if (!currentState.draft || !currentState.savedResume?._id) {
      return { ok: false, reason: "no_draft" };
    }

    const resumeId = currentState.savedResume._id;
    const patchPayload = buildResumePatchPayload(
      currentState.savedResume,
      currentState.draft,
      currentState.revision
    );

    const validation = validateResumeDraft(currentState.draft, {
      patchPayload,
    });
    if (!validation.valid) {
      if (validation.firstInvalidSection === "design") {
        setDesignDrawerOpen(true);
      }
      dispatch({
        type: "SET_VALIDATION_ERRORS",
        errors: validation.errors,
        message: validation.firstErrorMessage || "Fix validation issues before saving.",
        focusSection:
          validation.firstInvalidSection === "design"
            ? stateRef.current.activeSection
            : validation.firstInvalidSection,
      });
      return {
        ok: false,
        reason: "validation",
        message: validation.firstErrorMessage,
      };
    }

    if (!patchPayload) {
      return { ok: true, cleanAfterSave: true };
    }

    savingInFlightRef.current = true;
    const epoch = getSessionEpoch();
    const reqId = ++saveRequestIdRef.current;
    const snapshot = deepClone(currentState.draft);
    saveAbortRef.current?.abort();
    const controller = new AbortController();
    saveAbortRef.current = controller;

    dispatch({ type: "SAVE_START", snapshot });

    try {
      const data = await updateResumeById(resumeId, patchPayload, {
        signal: controller.signal,
      });
      if (
        epoch !== getSessionEpoch() ||
        reqId !== saveRequestIdRef.current ||
        activeResumeIdRef.current !== resumeId
      ) {
        return { ok: false, reason: "stale_request" };
      }

      const reconciled = reconcileSaveSuccess({
        submittedSnapshot: snapshot,
        serverResume: data.resume,
        currentDraft: stateRef.current.draft,
      });
      const stillDirtyAfterSave = isDraftDirty(data.resume, reconciled);

      dispatch({
        type: "SAVE_SUCCESS",
        resume: data.resume,
        unchanged: Boolean(data.unchanged),
      });

      fetchSavedResumes({ page: 1, append: false, silent: true });

      return { ok: true, cleanAfterSave: !stillDirtyAfterSave };
    } catch (err) {
      if (
        epoch !== getSessionEpoch() ||
        reqId !== saveRequestIdRef.current ||
        activeResumeIdRef.current !== resumeId
      ) {
        return { ok: false, reason: "stale_request" };
      }

      const status = err.response?.status;
      const errData = err.response?.data || {};

      if (status === 409 && errData.code === "REVISION_CONFLICT") {
        dispatch({
          type: "SAVE_CONFLICT",
          currentRevision: errData.currentRevision,
          message: errData.message,
        });
        return { ok: false, reason: "conflict", message: errData.message };
      }

      if (status === 400 || status === 413) {
        const msg =
          errData.message || "Server rejected resume update due to validation constraints.";
        const inferred = inferSectionFromServerError(
          msg,
          stateRef.current.draft?.customSections || []
        );
        dispatch({
          type: "SAVE_ERROR",
          error: msg,
          uncertain: false,
          focusSection: inferred,
        });
        return { ok: false, reason: "server_validation", message: msg };
      }

      // Network drop, timeout, cancellation, or 5xx -> save outcome is uncertain
      const uncertainMsg =
        errData.message ||
        "Connection interrupted before confirmation. Your local changes are preserved — check the server revision before retrying.";
      dispatch({
        type: "SAVE_ERROR",
        error: uncertainMsg,
        uncertain: true,
      });
      return { ok: false, reason: "uncertain", message: uncertainMsg };
    } finally {
      savingInFlightRef.current = false;
    }
  }, [fetchSavedResumes, getSessionEpoch]);

  const handleDownloadPdf = useCallback(async () => {
    if (exportingInFlightRef.current) return;
    const current = stateRef.current;
    if (!current?.draft) return;

    exportingInFlightRef.current = true;
    setExportingPdf(true);
    setPdfFeedback(null);

    const dirtyAtStart = isDraftDirty(current.savedResume, current.draft);
    const resumeIdAtStart = activeResumeIdRef.current;

    try {
      const result = await exportResumeDraftToPdf({
        draft: current.draft,
        isDirty: dirtyAtStart,
        resumeId: resumeIdAtStart,
        getSessionEpoch,
        getActiveResumeId: () => activeResumeIdRef.current,
        isDisposed: () => disposedRef.current,
      });

      if (disposedRef.current || result.status !== "success") return;

      const pagesLabel = `${result.pageCount} ${result.pageCount === 1 ? "page" : "pages"}`;
      const sizeLabel = result.pageSpec?.key || "A4";
      const unsavedNote = result.includedUnsavedChanges
        ? " Includes unsaved local edits."
        : "";
      setPdfFeedback({
        type: "success",
        message: `Downloaded ${result.filename} (${pagesLabel}, ${sizeLabel}).${unsavedNote}`,
      });
    } catch (err) {
      if (disposedRef.current || err?.code === "EXPORT_CANCELLED") return;
      setPdfFeedback({
        type: "error",
        message: err?.message || "Could not generate resume PDF. Please try again.",
      });
    } finally {
      if (!disposedRef.current) {
        exportingInFlightRef.current = false;
        setExportingPdf(false);
      }
    }
  }, [getSessionEpoch]);

  const openAiImproveTarget = useCallback((target) => {
    const current = stateRef.current;
    if (!current?.draft) return;
    const resolved = resolveTargetFieldValue(
      current.draft,
      target,
      current.bulletKeys
    );
    if (!resolved.exists || !resolved.currentText.trim()) return;

    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiRequestIdRef.current += 1;
    aiInFlightRef.current = false;

    setAiModal({
      open: true,
      target,
      originalSnapshot: resolved.currentText,
      selectedAction: "improve_wording",
      includeContext: false,
      loading: false,
      error: "",
      suggestion: null,
    });
  }, []);

  const handleGenerateAiSuggestion = useCallback(
    async (actionOverride = null) => {
      if (aiInFlightRef.current) return;
      const current = stateRef.current;
      const modal = aiModal;
      if (!current?.draft || !modal.target) return;

      const resolved = resolveTargetFieldValue(
        current.draft,
        modal.target,
        current.bulletKeys
      );
      if (!resolved.exists) {
        setAiModal((prev) => ({
          ...prev,
          loading: false,
          error: "The target entry or bullet no longer exists in your draft.",
        }));
        return;
      }
      if (!resolved.currentText.trim()) {
        setAiModal((prev) => ({
          ...prev,
          loading: false,
          error: "Enter some text in this field before generating an AI suggestion.",
        }));
        return;
      }

      const actionToRun = actionOverride || modal.selectedAction || "improve_wording";
      const epoch = getSessionEpoch();
      const resumeId = activeResumeIdRef.current;
      const reqId = ++aiRequestIdRef.current;
      const snapshot = resolved.currentText;

      aiInFlightRef.current = true;
      aiAbortRef.current?.abort();
      const controller = new AbortController();
      aiAbortRef.current = controller;

      const secHeading = modal.target.customSectionId
        ? current.draft.customSections?.find((s) => s.id === modal.target.customSectionId)?.title
        : current.draft.sectionMeta?.customTitles?.[modal.target.sectionKey] ||
          DEFAULT_SECTION_TITLES[modal.target.sectionKey] ||
          modal.target.sectionKey;

      const contextSnippet = modal.includeContext
        ? buildOptionalEntryContext(current.draft, modal.target, secHeading)
        : null;

      setAiModal((prev) => ({
        ...prev,
        selectedAction: actionToRun,
        originalSnapshot: snapshot,
        loading: true,
        error: "",
      }));

      try {
        const result = await requestFieldImprovement({
          sectionText: snapshot,
          action: actionToRun,
          fieldType: modal.target.fieldType,
          includeContext: Boolean(modal.includeContext && contextSnippet),
          contextSnippet,
          signal: controller.signal,
        });

        if (
          disposedRef.current ||
          epoch !== getSessionEpoch() ||
          reqId !== aiRequestIdRef.current ||
          activeResumeIdRef.current !== resumeId
        ) {
          return;
        }

        setAiModal((prev) => ({
          ...prev,
          loading: false,
          error: "",
          originalSnapshot: snapshot,
          suggestion: result,
        }));
      } catch (err) {
        if (
          disposedRef.current ||
          err?.code === "ERR_CANCELED" ||
          err?.name === "CanceledError" ||
          epoch !== getSessionEpoch() ||
          reqId !== aiRequestIdRef.current ||
          activeResumeIdRef.current !== resumeId
        ) {
          return;
        }

        setAiModal((prev) => ({
          ...prev,
          loading: false,
          error:
            err?.response?.data?.message ||
            err?.message ||
            "AI resume improvement is currently unavailable. Please try again shortly.",
        }));
      } finally {
        if (reqId === aiRequestIdRef.current && !disposedRef.current) {
          aiInFlightRef.current = false;
        }
      }
    },
    [aiModal, getSessionEpoch]
  );

  const handleApplyAiSuggestion = useCallback(() => {
    const current = stateRef.current;
    if (!current?.draft || !aiModal.target || !aiModal.suggestion) return;

    const applied = applyAiSuggestionToDraft({
      draft: current.draft,
      resumeId: activeResumeIdRef.current,
      target: aiModal.target,
      suggestion: aiModal.suggestion,
      originalTextSnapshot: aiModal.originalSnapshot,
      bulletKeys: current.bulletKeys,
    });

    if (!applied.ok) {
      setAiModal((prev) => ({
        ...prev,
        error: applied.message || "Could not apply suggestion cleanly.",
      }));
      return;
    }

    dispatch({
      type: "UPDATE_DRAFT",
      updater: () => applied.nextDraft,
      clearAllErrors: true,
    });
    setAiUndoRecord(applied.undoRecord);
    setAiUndoError("");
    closeAiImproveModal();
  }, [aiModal, closeAiImproveModal]);

  const handleUndoAiEdit = useCallback(() => {
    const current = stateRef.current;
    if (!current?.draft || !aiUndoRecord) return;
    const undone = undoAiSuggestionInDraft({
      draft: current.draft,
      resumeId: activeResumeIdRef.current,
      undoRecord: aiUndoRecord,
      bulletKeys: current.bulletKeys,
    });
    if (!undone.ok) {
      setAiUndoError(undone.message || "Could not undo this AI edit cleanly.");
      return;
    }
    dispatch({
      type: "UPDATE_DRAFT",
      updater: () => undone.nextDraft,
    });
    setAiUndoRecord(null);
    setAiUndoError("");
  }, [aiUndoRecord]);

  const activeAssessmentKey = state.savedResume?._id || "__draft__";
  const currentDraftFingerprint = computeAssessmentDraftFingerprint(state.draft);
  const currentResumeAssessment =
    assessmentsByResumeId[activeAssessmentKey]?.resume || null;
  const currentJobMatchAssessment =
    assessmentsByResumeId[activeAssessmentKey]?.jobMatch || null;
  const currentJobDescriptionText =
    jdTextByResumeId[activeAssessmentKey] || "";

  const abortAllAssessmentRequests = useCallback((clearAllState = false) => {
    resumeAnalysisReqIdRef.current += 1;
    jobMatchReqIdRef.current += 1;
    resumeAiFbReqIdRef.current += 1;
    jobMatchAiFbReqIdRef.current += 1;
    resumeAnalysisAbortRef.current?.abort();
    jobMatchAbortRef.current?.abort();
    resumeAiFbAbortRef.current?.abort();
    jobMatchAiFbAbortRef.current?.abort();
    pdfByteCacheRef.current?.clear();
    setResumeAnalysisStatus({ loading: false, error: "" });
    setJobMatchStatus({ loading: false, error: "" });
    if (clearAllState) {
      setImportModalOpen(false);
      setAnalysisDrawerOpen(false);
      setAssessmentsByResumeId({});
      setJdTextByResumeId({});
    }
  }, []);

  useEffect(() => {
    const unregister = registerAbortCallback(() => {
      abortAllAssessmentRequests(true);
    });
    return () => {
      unregister();
      abortAllAssessmentRequests(true);
    };
  }, [registerAbortCallback, abortAllAssessmentRequests]);

  useEffect(() => {
    // Switching drafts/lists releases previous active PDF bytes and aborts in-flight requests
    abortAllAssessmentRequests(false);
    setAnalysisDrawerOpen(false);
  }, [state.savedResume?._id, abortAllAssessmentRequests]);

  useEffect(() => {
    // Eagerly release cached PDF bytes whenever rendered content/formatting changes
    const resumeId = state.savedResume?._id || null;
    const epoch = getSessionEpoch();
    if (
      pdfByteCacheRef.current?.hasEntry() &&
      !pdfByteCacheRef.current.get({
        sessionEpoch: epoch,
        resumeId,
        draftFingerprint: currentDraftFingerprint,
      })
    ) {
      pdfByteCacheRef.current.clear();
    }
  }, [currentDraftFingerprint, state.savedResume?._id, getSessionEpoch]);

  const handleAnalyzeResumeAssessment = useCallback(async () => {
    const current = stateRef.current;
    if (!current?.draft || resumeAnalysisStatus.loading) return;

    const startedEpoch = getSessionEpoch();
    const startedResumeId = activeResumeIdRef.current;
    const assessmentKey = startedResumeId || "__draft__";
    const snapshot = deepClone(current.draft);
    const startedFingerprint = computeAssessmentDraftFingerprint(snapshot);
    const startedDateKey = getLocalDateKey();
    const reqId = ++resumeAnalysisReqIdRef.current;

    // Supersede any pending AI feedback for this resume before starting a fresh analysis
    resumeAiFbReqIdRef.current += 1;
    resumeAiFbAbortRef.current?.abort();
    resumeAnalysisAbortRef.current?.abort();
    const controller = new AbortController();
    resumeAnalysisAbortRef.current = controller;

    setResumeAnalysisStatus({ loading: true, error: "" });

    try {
      const isStillValid = () =>
        !disposedRef.current &&
        startedEpoch === getSessionEpoch() &&
        activeResumeIdRef.current === startedResumeId &&
        reqId === resumeAnalysisReqIdRef.current;

      const { bytes, reusedPdfBytes } = await getOrBuildAssessmentPdf({
        draftSnapshot: snapshot,
        draftFingerprint: startedFingerprint,
        resumeId: startedResumeId,
        sessionEpoch: startedEpoch,
        cache: pdfByteCacheRef.current,
        isStillValid,
      });

      const outcome = await analyzeBuilderResumePdf({
        pdfBytes: bytes,
        reusedPdfBytes,
        signal: controller.signal,
      });

      if (!isStillValid()) return;

      const nextRecord = {
        deterministic: outcome.deterministic,
        partialDiagnostics: outcome.partialDiagnostics,
        draftFingerprint: startedFingerprint,
        analyzedAt: new Date().toISOString(),
        analyzedDateKey: startedDateKey,
        deterministicRequestId: reqId,
        reusedPdfBytes: outcome.reusedPdfBytes,
        aiFeedback: null,
        aiLoading: false,
        aiError: "",
      };

      setAssessmentsByResumeId((prev) => ({
        ...prev,
        [assessmentKey]: {
          ...(prev[assessmentKey] || {}),
          resume: nextRecord,
        },
      }));
      setResumeAnalysisStatus({
        loading: false,
        error: outcome.ok ? "" : outcome.errorMessage || "",
      });
    } catch (err) {
      if (
        disposedRef.current ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        err?.code === "EXPORT_CANCELLED" ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        reqId !== resumeAnalysisReqIdRef.current
      ) {
        return;
      }
      setResumeAnalysisStatus({
        loading: false,
        error:
          err?.response?.data?.message ||
          err?.message ||
          "Failed to analyze resume PDF.",
      });
    }
  }, [resumeAnalysisStatus.loading, getSessionEpoch]);

  const handleRequestResumeAssessmentFeedback = useCallback(async () => {
    const startedEpoch = getSessionEpoch();
    const startedResumeId = activeResumeIdRef.current;
    const assessmentKey = startedResumeId || "__draft__";
    const record = assessmentsByResumeId[assessmentKey]?.resume;
    if (!record || record.aiLoading || !record.deterministic?.resumeContext) return;

    const currentFp = computeAssessmentDraftFingerprint(stateRef.current?.draft);
    if (getAssessmentFreshness(record, currentFp).isOutdated) return;

    const fbReqId = ++resumeAiFbReqIdRef.current;
    const targetDetId = record.deterministicRequestId;
    resumeAiFbAbortRef.current?.abort();
    const controller = new AbortController();
    resumeAiFbAbortRef.current = controller;

    setAssessmentsByResumeId((prev) => {
      const existing = prev[assessmentKey]?.resume;
      if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
      return {
        ...prev,
        [assessmentKey]: {
          ...(prev[assessmentKey] || {}),
          resume: { ...existing, aiLoading: true, aiError: "" },
        },
      };
    });

    try {
      const feedback = await requestBuilderResumeFeedback({
        analyzedDeterministic: record.deterministic,
        signal: controller.signal,
      });

      if (
        disposedRef.current ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        fbReqId !== resumeAiFbReqIdRef.current
      ) {
        return;
      }

      setAssessmentsByResumeId((prev) => {
        const existing = prev[assessmentKey]?.resume;
        if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
        return {
          ...prev,
          [assessmentKey]: {
            ...(prev[assessmentKey] || {}),
            resume: {
              ...existing,
              aiLoading: false,
              aiError: "",
              aiFeedback: feedback,
            },
          },
        };
      });
    } catch (err) {
      if (
        disposedRef.current ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        fbReqId !== resumeAiFbReqIdRef.current
      ) {
        return;
      }

      const msg =
        err?.response?.data?.message ||
        "AI qualitative feedback could not be loaded. Deterministic results remain intact.";
      setAssessmentsByResumeId((prev) => {
        const existing = prev[assessmentKey]?.resume;
        if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
        return {
          ...prev,
          [assessmentKey]: {
            ...(prev[assessmentKey] || {}),
            resume: {
              ...existing,
              aiLoading: false,
              aiError: msg,
            },
          },
        };
      });
    }
  }, [assessmentsByResumeId, getSessionEpoch]);

  const handleAnalyzeJobMatchAssessment = useCallback(async () => {
    const current = stateRef.current;
    const cleanJd = String(jdTextByResumeId[activeAssessmentKey] || "").trim();
    if (!current?.draft || jobMatchStatus.loading) return;
    if (!cleanJd) {
      setJobMatchStatus({
        loading: false,
        error: "Enter a target job description before analyzing Job Match.",
      });
      return;
    }

    const startedEpoch = getSessionEpoch();
    const startedResumeId = activeResumeIdRef.current;
    const assessmentKey = startedResumeId || "__draft__";
    const snapshot = deepClone(current.draft);
    const startedFingerprint = computeAssessmentDraftFingerprint(snapshot);
    const startedJdFingerprint = computeJobDescriptionFingerprint(cleanJd);
    const startedDateKey = getLocalDateKey();
    const reqId = ++jobMatchReqIdRef.current;

    jobMatchAiFbReqIdRef.current += 1;
    jobMatchAiFbAbortRef.current?.abort();
    jobMatchAbortRef.current?.abort();
    const controller = new AbortController();
    jobMatchAbortRef.current = controller;

    setJobMatchStatus({ loading: true, error: "" });

    try {
      const isStillValid = () =>
        !disposedRef.current &&
        startedEpoch === getSessionEpoch() &&
        activeResumeIdRef.current === startedResumeId &&
        reqId === jobMatchReqIdRef.current;

      const { bytes, reusedPdfBytes } = await getOrBuildAssessmentPdf({
        draftSnapshot: snapshot,
        draftFingerprint: startedFingerprint,
        resumeId: startedResumeId,
        sessionEpoch: startedEpoch,
        cache: pdfByteCacheRef.current,
        isStillValid,
      });

      const outcome = await analyzeBuilderJobMatchPdf({
        pdfBytes: bytes,
        jobDescription: cleanJd,
        reusedPdfBytes,
        signal: controller.signal,
      });

      if (!isStillValid()) return;

      const nextRecord = {
        deterministic: outcome.deterministic,
        partialDiagnostics: outcome.partialDiagnostics,
        draftFingerprint: startedFingerprint,
        jdFingerprint: startedJdFingerprint,
        analyzedJobDescription: cleanJd,
        analyzedAt: new Date().toISOString(),
        analyzedDateKey: startedDateKey,
        deterministicRequestId: reqId,
        reusedPdfBytes: outcome.reusedPdfBytes,
        aiFeedback: null,
        aiLoading: false,
        aiError: "",
      };

      setAssessmentsByResumeId((prev) => ({
        ...prev,
        [assessmentKey]: {
          ...(prev[assessmentKey] || {}),
          jobMatch: nextRecord,
        },
      }));
      setJobMatchStatus({
        loading: false,
        error: outcome.ok ? "" : outcome.errorMessage || "",
      });
    } catch (err) {
      if (
        disposedRef.current ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        err?.code === "EXPORT_CANCELLED" ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        reqId !== jobMatchReqIdRef.current
      ) {
        return;
      }
      setJobMatchStatus({
        loading: false,
        error:
          err?.response?.data?.message ||
          err?.message ||
          "Failed to evaluate Job Match on generated PDF.",
      });
    }
  }, [activeAssessmentKey, jdTextByResumeId, jobMatchStatus.loading, getSessionEpoch]);

  const handleRequestJobMatchAssessmentFeedback = useCallback(async () => {
    const startedEpoch = getSessionEpoch();
    const startedResumeId = activeResumeIdRef.current;
    const assessmentKey = startedResumeId || "__draft__";
    const record = assessmentsByResumeId[assessmentKey]?.jobMatch;
    if (!record || record.aiLoading || !record.deterministic?.resumeContext) return;

    const currentFp = computeAssessmentDraftFingerprint(stateRef.current?.draft);
    const currentJdFp = computeJobDescriptionFingerprint(
      jdTextByResumeId[assessmentKey] || ""
    );
    if (
      getAssessmentFreshness(record, currentFp, { currentJdFingerprint: currentJdFp })
        .isOutdated
    ) {
      return;
    }

    const fbReqId = ++jobMatchAiFbReqIdRef.current;
    const targetDetId = record.deterministicRequestId;
    jobMatchAiFbAbortRef.current?.abort();
    const controller = new AbortController();
    jobMatchAiFbAbortRef.current = controller;

    setAssessmentsByResumeId((prev) => {
      const existing = prev[assessmentKey]?.jobMatch;
      if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
      return {
        ...prev,
        [assessmentKey]: {
          ...(prev[assessmentKey] || {}),
          jobMatch: { ...existing, aiLoading: true, aiError: "" },
        },
      };
    });

    try {
      const feedback = await requestBuilderJobMatchFeedback({
        analyzedJobMatch: record.deterministic,
        analyzedJobDescription: record.analyzedJobDescription,
        signal: controller.signal,
      });

      if (
        disposedRef.current ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        fbReqId !== jobMatchAiFbReqIdRef.current
      ) {
        return;
      }

      setAssessmentsByResumeId((prev) => {
        const existing = prev[assessmentKey]?.jobMatch;
        if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
        return {
          ...prev,
          [assessmentKey]: {
            ...(prev[assessmentKey] || {}),
            jobMatch: {
              ...existing,
              aiLoading: false,
              aiError: "",
              aiFeedback: feedback,
            },
          },
        };
      });
    } catch (err) {
      if (
        disposedRef.current ||
        err?.code === "ERR_CANCELED" ||
        err?.name === "CanceledError" ||
        startedEpoch !== getSessionEpoch() ||
        activeResumeIdRef.current !== startedResumeId ||
        fbReqId !== jobMatchAiFbReqIdRef.current
      ) {
        return;
      }

      const msg =
        err?.response?.data?.message ||
        "AI Job Match insights could not be loaded. Deterministic results remain intact.";
      setAssessmentsByResumeId((prev) => {
        const existing = prev[assessmentKey]?.jobMatch;
        if (!existing || existing.deterministicRequestId !== targetDetId) return prev;
        return {
          ...prev,
          [assessmentKey]: {
            ...(prev[assessmentKey] || {}),
            jobMatch: {
              ...existing,
              aiLoading: false,
              aiError: msg,
            },
          },
        };
      });
    }
  }, [assessmentsByResumeId, jdTextByResumeId, getSessionEpoch]);

  const handleCheckServerRevision = async () => {
    const resumeId = state.savedResume?._id;
    if (!resumeId) return;
    const epoch = getSessionEpoch();
    const reqId = ++openRequestIdRef.current;
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;

    try {
      const data = await getResumeById(resumeId, { signal: controller.signal });
      if (epoch !== getSessionEpoch() || reqId !== openRequestIdRef.current) return;
      const latestRev = data.resume?.revision;
      if (typeof latestRev === "number" && latestRev !== state.revision) {
        dispatch({
          type: "SAVE_CONFLICT",
          currentRevision: latestRev,
          message: `The server already holds Rev ${latestRev}. Review before discarding your local draft.`,
        });
      } else {
        dispatch({ type: "CLEAR_UNCERTAIN_SAVE" });
      }
    } catch (err) {
      if (err?.code === "ERR_CANCELED" || epoch !== getSessionEpoch()) return;
      dispatch({
        type: "SAVE_ERROR",
        error:
          err.response?.data?.message || "Unable to reach server to check revision.",
        uncertain: true,
      });
    }
  };

  const handleConfirmReloadConflict = async () => {
    const resumeId = state.savedResume?._id;
    if (!resumeId) return;
    setReloadingConflict(true);
    const epoch = getSessionEpoch();
    const reqId = ++openRequestIdRef.current;
    openAbortRef.current?.abort();
    const controller = new AbortController();
    openAbortRef.current = controller;

    try {
      const data = await getResumeById(resumeId, { signal: controller.signal });
      if (epoch !== getSessionEpoch() || reqId !== openRequestIdRef.current) return;
      setDesignDrawerOpen(false);
      setDesignUndoSnapshot(null);
      setPdfFeedback(null);
      setAiUndoRecord(null);
      setAiUndoError("");
      closeAiImproveModal();
      dispatch({ type: "OPEN_SUCCESS", resume: data.resume });
      fetchSavedResumes({ page: 1, append: false, silent: true });
    } catch (err) {
      if (err?.code === "ERR_CANCELED" || epoch !== getSessionEpoch()) return;
      dispatch({
        type: "SAVE_ERROR",
        error: err.response?.data?.message || "Failed to reload latest resume version.",
      });
    } finally {
      setReloadingConflict(false);
    }
  };

  const handleBackToList = () => {
    if (dirty) {
      setPendingNavError("");
      setReturnToListPending(true);
      return;
    }
    activeResumeIdRef.current = null;
    openAbortRef.current?.abort();
    setDesignDrawerOpen(false);
    setDesignUndoSnapshot(null);
    setPdfFeedback(null);
    setAiUndoRecord(null);
    setAiUndoError("");
    closeAiImproveModal();
    dispatch({ type: "RETURN_TO_LIST" });
    fetchSavedResumes({ page: 1, append: false });
  };

  const handleUnsavedStay = () => {
    setPendingNavError("");
    setReturnToListPending(false);
    if (blocker.state === "blocked") {
      blocker.reset();
    }
  };

  const handleUnsavedDiscard = () => {
    setPendingNavError("");
    if (returnToListPending) {
      setReturnToListPending(false);
      activeResumeIdRef.current = null;
      setDesignDrawerOpen(false);
      setDesignUndoSnapshot(null);
      setAiUndoRecord(null);
      setAiUndoError("");
      closeAiImproveModal();
      dispatch({ type: "RETURN_TO_LIST" });
      fetchSavedResumes({ page: 1, append: false });
      return;
    }
    if (blocker.state === "blocked") {
      blocker.proceed();
    }
  };

  const handleUnsavedSaveAndContinue = async () => {
    setPendingNavError("");
    const result = await performSave();
    if (!result.ok) {
      setPendingNavError(
        result.message || "Could not complete save. Review errors before leaving."
      );
      return;
    }
    if (!result.cleanAfterSave) {
      setPendingNavError(
        "New local edits were made while saving. Save again cleanly before leaving."
      );
      return;
    }
    if (returnToListPending) {
      setReturnToListPending(false);
      activeResumeIdRef.current = null;
      setDesignDrawerOpen(false);
      setDesignUndoSnapshot(null);
      setAiUndoRecord(null);
      setAiUndoError("");
      closeAiImproveModal();
      dispatch({ type: "RETURN_TO_LIST" });
      fetchSavedResumes({ page: 1, append: false });
      return;
    }
    if (blocker.state === "blocked") {
      blocker.proceed();
    }
  };

  // Section management helpers
  const moveSection = (sectionKey, dir) => {
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => {
        const order = [...(d.sectionMeta?.order || [])];
        const idx = order.indexOf(sectionKey);
        const target = idx + dir;
        if (idx === -1 || target < 0 || target >= order.length) return d;
        [order[idx], order[target]] = [order[target], order[idx]];
        return {
          ...d,
          sectionMeta: { ...d.sectionMeta, order },
        };
      },
    });
  };

  const toggleSectionHidden = (sectionKey) => {
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => {
        const current = new Set(d.sectionMeta?.hiddenSections || []);
        if (current.has(sectionKey)) current.delete(sectionKey);
        else current.add(sectionKey);
        return {
          ...d,
          sectionMeta: { ...d.sectionMeta, hiddenSections: [...current] },
        };
      },
    });
  };

  const renameSection = (sectionKey, newTitle) => {
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => {
        const isCustom = (d.customSections || []).some((s) => s.id === sectionKey);
        if (isCustom) {
          return {
            ...d,
            customSections: d.customSections.map((s) =>
              s.id === sectionKey ? { ...s, title: newTitle } : s
            ),
          };
        }
        const nextTitles = { ...(d.sectionMeta?.customTitles || {}) };
        if (newTitle.trim()) nextTitles[sectionKey] = newTitle;
        else delete nextTitles[sectionKey];
        return {
          ...d,
          sectionMeta: { ...d.sectionMeta, customTitles: nextTitles },
        };
      },
    });
  };

  const addCustomSection = () => {
    if ((state.draft?.customSections?.length || 0) >= RESUME_LIMITS.customSections.maxSections) {
      return;
    }
    const newSec = {
      id: createEntryId("custom"),
      title: "",
      items: [],
    };
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        customSections: [...(d.customSections || []), newSec],
      }),
    });
    dispatch({ type: "SET_ACTIVE_SECTION", sectionKey: newSec.id });
  };

  const deleteCustomSection = (sectionId) => {
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        customSections: (d.customSections || []).filter((s) => s.id !== sectionId),
      }),
    });
    if (state.activeSection === sectionId) {
      dispatch({ type: "SET_ACTIVE_SECTION", sectionKey: "personalInfo" });
    }
  };

  const requestConfirmRemove = ({ title, message, onConfirm }) => {
    setConfirmTarget({ type: "entry", title, message, onConfirm });
  };

  // List view
  if (state.mode === "list") {
    return (
      <>
        {state.loadingResume && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text-secondary)]">
            <Loader2 size={16} className="animate-spin" />
            Loading resume draft...
          </div>
        )}

        <ResumeDraftList
          resumes={state.resumes}
          pagination={state.pagination}
          loadingList={state.loadingList}
          loadingMore={state.loadingMore}
          loadingResume={state.loadingResume}
          listError={state.listError}
          loadError={state.loadError}
          creating={state.creating}
          deletingId={state.deletingId}
          onCreateDraft={handleCreateDraft}
          onOpenImportModal={() => setImportModalOpen(true)}
          importButtonRef={importButtonRef}
          onOpenResume={handleOpenResume}
          onRequestDelete={(resume) =>
            setConfirmTarget({
              type: "draft",
              resume,
              title: "Delete saved resume",
              message: `Permanently delete "${resume.title || "Untitled Resume"}"? This action cannot be undone.`,
            })
          }
          onRetryList={() => fetchSavedResumes({ page: 1, append: false })}
          onLoadMore={() =>
            fetchSavedResumes({
              page: (state.pagination?.page || 1) + 1,
              append: true,
            })
          }
        />

        <ConfirmDeleteModal
          target={confirmTarget}
          busy={Boolean(state.deletingId)}
          onCancel={() => setConfirmTarget(null)}
          onConfirm={handleDeleteDraftConfirm}
        />

        <ResumeImportModal
          key={sessionEpoch}
          open={importModalOpen}
          getSessionEpoch={getSessionEpoch}
          returnFocusRef={importButtonRef}
          onClose={() => setImportModalOpen(false)}
          onRefreshList={() => fetchSavedResumes({ page: 1, append: false, silent: true })}
          onCreatedResume={(resume) => {
            setImportModalOpen(false);
            activeResumeIdRef.current = resume._id || null;
            dispatch({ type: "OPEN_SUCCESS", resume });
            fetchSavedResumes({ page: 1, append: false, silent: true });
          }}
        />
      </>
    );
  }

  // Editor view
  const draft = state.draft;
  const order = draft?.sectionMeta?.order || [];
  const orderedTabs = ["personalInfo", ...order];
  const currentTabIdx = orderedTabs.indexOf(state.activeSection);
  const prevSectionKey = currentTabIdx > 0 ? orderedTabs[currentTabIdx - 1] : null;
  const nextSectionKey =
    currentTabIdx >= 0 && currentTabIdx < orderedTabs.length - 1
      ? orderedTabs[currentTabIdx + 1]
      : null;

  const hiddenSet = new Set(draft?.sectionMeta?.hiddenSections || []);
  const customTitles = draft?.sectionMeta?.customTitles || {};
  const customSections = draft?.customSections || [];
  const customIndex = customSections.findIndex((s) => s.id === state.activeSection);

  const getSectionHeading = (key) => {
    if (key === "personalInfo") return DEFAULT_SECTION_TITLES.personalInfo;
    const customSec = customSections.find((s) => s.id === key);
    if (customSec) return customSec.title || "Untitled Custom Section";
    return customTitles[key] || DEFAULT_SECTION_TITLES[key] || key;
  };

  const canSplit = workspaceWidth >= 900;
  const resolvedViewMode =
    viewPreference === "preview"
      ? "preview"
      : viewPreference === "editor"
        ? "editor"
        : canSplit
          ? "split"
          : "editor";
  const isSplitMode = resolvedViewMode === "split";
  const compactSectionRail = isSplitMode && workspaceWidth < 1240;

  const editorSectionEl = (
    <section
      aria-label={getSectionHeading(state.activeSection)}
      className="min-w-0 space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6"
    >
          {(aiUndoRecord || aiUndoError) && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                aiUndoError
                  ? "border-amber-500/30 bg-[var(--warning-soft)] text-[var(--warning)]"
                  : "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Sparkles size={13} className="shrink-0 text-[var(--accent)]" />
                <span>
                  {aiUndoError ||
                    `Applied AI suggestion to ${aiUndoRecord.fieldLabel}.`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {aiUndoRecord && !aiUndoError && (
                  <button
                    type="button"
                    onClick={handleUndoAiEdit}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <RotateCcw size={12} />
                    Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAiUndoRecord(null);
                    setAiUndoError("");
                  }}
                  aria-label="Dismiss AI edit notice"
                  className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {state.activeSection === "personalInfo" && (
            <PersonalInfoEditor
              personalInfo={draft?.personalInfo}
              errors={state.validationErrors}
              onChangePersonalInfo={(nextPi, errKey) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { personalInfo: nextPi },
                  clearErrorKey: errKey,
                })
              }
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {state.activeSection === "summary" && (
            <SummaryEditor
              sectionTitle={getSectionHeading("summary")}
              summary={draft?.summary}
              isHidden={hiddenSet.has("summary")}
              error={state.validationErrors?.summary}
              onChange={(val) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { summary: val },
                  clearErrorKey: "summary",
                })
              }
              onImprove={() =>
                openAiImproveTarget({
                  sectionKey: "summary",
                  fieldType: "summary",
                })
              }
            />
          )}

          {state.activeSection === "technicalSkills" && (
            <TechnicalSkillsEditor
              sectionTitle={getSectionHeading("technicalSkills")}
              groups={draft?.technicalSkills}
              isHidden={hiddenSet.has("technicalSkills")}
              errors={state.validationErrors}
              onChange={(nextGroups, errKey) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { technicalSkills: nextGroups },
                  clearErrorKey: errKey,
                })
              }
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {["education", "experience", "projects", "certifications"].includes(
            state.activeSection
          ) && (
            <RepeatableEntrySection
              sectionKey={state.activeSection}
              sectionTitle={getSectionHeading(state.activeSection)}
              entries={draft?.[state.activeSection]}
              bulletKeys={state.bulletKeys}
              isHidden={hiddenSet.has(state.activeSection)}
              errors={state.validationErrors}
              onChange={(nextEntries, errKey, bulletOp) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { [state.activeSection]: nextEntries },
                  clearErrorKey: errKey,
                  bulletOp,
                })
              }
              onImproveBullet={
                state.activeSection === "experience" ||
                state.activeSection === "projects"
                  ? openAiImproveTarget
                  : undefined
              }
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {["achievements", "languages"].includes(state.activeSection) && (
            <SimpleEntryListEditor
              sectionKey={state.activeSection}
              sectionTitle={getSectionHeading(state.activeSection)}
              entries={draft?.[state.activeSection]}
              isHidden={hiddenSet.has(state.activeSection)}
              errors={state.validationErrors}
              onChange={(nextEntries, errKey) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { [state.activeSection]: nextEntries },
                  clearErrorKey: errKey,
                })
              }
              onImproveAchievement={
                state.activeSection === "achievements"
                  ? ({ entryId }) =>
                      openAiImproveTarget({
                        sectionKey: "achievements",
                        fieldType: "achievement",
                        entryId,
                      })
                  : undefined
              }
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {customIndex !== -1 && (
            <CustomSectionsEditor
              section={customSections[customIndex]}
              sectionIndex={customIndex}
              bulletKeys={state.bulletKeys}
              isHidden={hiddenSet.has(customSections[customIndex].id)}
              errors={state.validationErrors}
              onChangeSection={(updatedSec, errKey, bulletOp) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: (d) => ({
                    ...d,
                    customSections: d.customSections.map((s) =>
                      s.id === updatedSec.id ? updatedSec : s
                    ),
                  }),
                  clearErrorKey: errKey,
                  bulletOp,
                })
              }
              onImproveField={openAiImproveTarget}
              onDeleteSection={() =>
                deleteCustomSection(customSections[customIndex].id)
              }
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {/* Previous / Next section footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              disabled={!prevSectionKey}
              onClick={() =>
                prevSectionKey &&
                dispatch({
                  type: "SET_ACTIVE_SECTION",
                  sectionKey: prevSectionKey,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              <ArrowLeft size={14} />
              {prevSectionKey
                ? `Previous: ${getSectionHeading(prevSectionKey)}`
                : "First section"}
            </button>

            <button
              type="button"
              disabled={!nextSectionKey}
              onClick={() =>
                nextSectionKey &&
                dispatch({
                  type: "SET_ACTIVE_SECTION",
                  sectionKey: nextSectionKey,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              {nextSectionKey
                ? `Next: ${getSectionHeading(nextSectionKey)}`
                : "Last section"}
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
  );

  const sectionNavEl = (
    <ResumeSectionNav
      draft={draft}
      activeSection={state.activeSection}
      validationErrors={state.validationErrors}
      compactHorizontalOnly={compactSectionRail}
      onSelectSection={(key) =>
        dispatch({ type: "SET_ACTIVE_SECTION", sectionKey: key })
      }
      onMoveSection={moveSection}
      onToggleHidden={toggleSectionHidden}
      onAddCustomSection={addCustomSection}
    />
  );

  const handleUpdateTemplateSetting = (field, value) => {
    setDesignUndoSnapshot(null);
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        templateSettings: {
          ...createDefaultTemplateSettings(),
          ...(d.templateSettings || {}),
          [field]: value,
        },
      }),
      clearErrorKey: `templateSettings.${field}`,
    });
  };

  const handleApplyFormattingPreset = (presetKey) => {
    setDesignUndoSnapshot(null);
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        templateSettings: applyFormattingPreset(d.templateSettings, presetKey),
      }),
      clearAllErrors: false,
    });
  };

  const handleConfirmResetDefaults = () => {
    const previous = deepClone(
      state.draft?.templateSettings || createDefaultTemplateSettings()
    );
    setDesignUndoSnapshot(previous);
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        templateSettings: createDefaultTemplateSettings(),
      }),
    });
  };

  const handleUndoResetDefaults = () => {
    if (!designUndoSnapshot) return;
    const restored = deepClone(designUndoSnapshot);
    setDesignUndoSnapshot(null);
    setPdfFeedback(null);
    dispatch({
      type: "UPDATE_DRAFT",
      updater: (d) => ({
        ...d,
        templateSettings: restored,
      }),
    });
  };

  const handleNavigateFromRecommendation = (sectionKey) => {
    setAnalysisDrawerOpen(false);
    dispatch({ type: "SET_ACTIVE_SECTION", sectionKey });
    if (viewPreference === "preview") {
      setViewPreference(canSplit ? "split" : "editor");
    }
  };

  return (
    <div ref={workspaceRef} className="min-w-0 space-y-6">
      <ResumeEditorToolbar
        title={draft?.title ?? ""}
        revision={state.revision}
        dirty={dirty}
        saving={state.saving}
        conflict={state.conflict}
        uncertainSave={state.uncertainSave}
        validationErrorCount={Object.keys(state.validationErrors || {}).length}
        saveError={state.saveError}
        titleError={state.validationErrors?.title}
        viewMode={resolvedViewMode}
        canSplit={canSplit}
        designDrawerOpen={designDrawerOpen}
        designButtonRef={designButtonRef}
        analysisDrawerOpen={analysisDrawerOpen}
        analyzeButtonRef={analyzeButtonRef}
        hasAssessment={Boolean(currentResumeAssessment || currentJobMatchAssessment)}
        assessmentOutdated={Boolean(
          (currentResumeAssessment &&
            getAssessmentFreshness(currentResumeAssessment, currentDraftFingerprint)
              .isOutdated) ||
            (currentJobMatchAssessment &&
              getAssessmentFreshness(currentJobMatchAssessment, currentDraftFingerprint, {
                currentJdFingerprint: computeJobDescriptionFingerprint(
                  currentJobDescriptionText
                ),
              }).isOutdated)
        )}
        exportingPdf={exportingPdf}
        pdfFeedback={pdfFeedback}
        onChangeViewMode={setViewPreference}
        onTitleChange={(nextTitle) =>
          dispatch({
            type: "UPDATE_DRAFT",
            updater: { title: nextTitle },
            clearErrorKey: "title",
          })
        }
        onSave={performSave}
        onDownloadPdf={handleDownloadPdf}
        onDismissPdfFeedback={() => setPdfFeedback(null)}
        onBackToList={handleBackToList}
        onOpenSectionManager={() => setSectionManagerOpen(true)}
        onToggleDesignDrawer={() => setDesignDrawerOpen((prev) => !prev)}
        onToggleAnalysisDrawer={() => setAnalysisDrawerOpen((prev) => !prev)}
        onCheckServerRevision={handleCheckServerRevision}
        onOpenConflictModal={() => {}}
      />

      {(currentResumeAssessment || currentJobMatchAssessment) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs shadow-[var(--shadow-sm)]"
        >
          <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)]">
            {currentResumeAssessment && (() => {
              const f = getAssessmentFreshness(
                currentResumeAssessment,
                currentDraftFingerprint
              );
              const atsScore =
                currentResumeAssessment.deterministic?.atsCompatibility?.scoreRange
                  ?.displayText || "Unavailable";
              const qualScore =
                currentResumeAssessment.deterministic?.resumeQuality?.scoreRange
                  ?.displayText || "Unavailable";
              return (
                <span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    Parse Readiness: {atsScore} · Resume Quality: {qualScore}
                  </span>{" "}
                  <span
                    className={
                      f.isOutdated
                        ? "ml-1.5 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 font-medium text-[var(--warning)]"
                        : "ml-1.5 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-medium text-[var(--success)]"
                    }
                  >
                    {f.isOutdated ? "Outdated" : "Current"}
                  </span>
                </span>
              );
            })()}
            {currentJobMatchAssessment && (() => {
              const jf = getAssessmentFreshness(
                currentJobMatchAssessment,
                currentDraftFingerprint,
                {
                  currentJdFingerprint: computeJobDescriptionFingerprint(
                    currentJobDescriptionText
                  ),
                }
              );
              const jmScore =
                currentJobMatchAssessment.deterministic?.jobMatchAssessment
                  ?.scoreRange?.displayText || "Unavailable";
              return (
                <span>
                  <span className="font-semibold text-[var(--text-primary)]">
                    Job Match: {jmScore}
                  </span>{" "}
                  <span
                    className={
                      jf.isOutdated
                        ? "ml-1.5 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 font-medium text-[var(--warning)]"
                        : "ml-1.5 rounded-full bg-[var(--success-soft)] px-2 py-0.5 font-medium text-[var(--success)]"
                    }
                  >
                    {jf.isOutdated ? "Outdated" : "Current"}
                  </span>
                </span>
              );
            })()}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAnalysisDrawerOpen(true)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              View Assessment
            </button>
          </div>
        </div>
      )}

      {resolvedViewMode === "preview" && (
        <ResumePreviewPanel draft={draft} isSplitMode={false} />
      )}

      {resolvedViewMode === "editor" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[290px_minmax(0,1fr)] lg:items-start">
          {sectionNavEl}
          {editorSectionEl}
        </div>
      )}

      {resolvedViewMode === "split" &&
        (compactSectionRail ? (
          <div className="space-y-5">
            {sectionNavEl}
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] xl:items-start">
              {editorSectionEl}
              <div className="min-w-0 xl:sticky xl:top-4">
                <ResumePreviewPanel draft={draft} isSplitMode />
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[250px_minmax(0,1fr)_minmax(0,0.92fr)] xl:items-start">
            {sectionNavEl}
            {editorSectionEl}
            <div className="min-w-0 xl:sticky xl:top-4">
              <ResumePreviewPanel draft={draft} isSplitMode />
            </div>
          </div>
        ))}

      <SectionSettingsModal
        open={sectionManagerOpen}
        draft={draft}
        onClose={() => setSectionManagerOpen(false)}
        onMoveSection={moveSection}
        onToggleHidden={toggleSectionHidden}
        onRenameSection={renameSection}
      />

      <DesignSettingsDrawer
        open={designDrawerOpen}
        templateSettings={draft?.templateSettings}
        validationErrors={state.validationErrors}
        undoSnapshot={designUndoSnapshot}
        returnFocusRef={designButtonRef}
        onClose={() => setDesignDrawerOpen(false)}
        onViewPreviewMobile={() => {
          setDesignDrawerOpen(false);
          setViewPreference("preview");
        }}
        onUpdateSetting={handleUpdateTemplateSetting}
        onApplyPreset={handleApplyFormattingPreset}
        onConfirmResetDefaults={handleConfirmResetDefaults}
        onUndoReset={handleUndoResetDefaults}
      />

      <ResumeAnalysisDrawer
        open={analysisDrawerOpen}
        draft={draft}
        currentDraftFingerprint={currentDraftFingerprint}
        resumeRecord={currentResumeAssessment}
        jobMatchRecord={currentJobMatchAssessment}
        jobDescriptionText={currentJobDescriptionText}
        analyzingResume={resumeAnalysisStatus.loading}
        resumeError={resumeAnalysisStatus.error}
        analyzingJobMatch={jobMatchStatus.loading}
        jobMatchError={jobMatchStatus.error}
        returnFocusRef={analyzeButtonRef}
        onClose={() => setAnalysisDrawerOpen(false)}
        onChangeJobDescription={(nextJd) =>
          setJdTextByResumeId((prev) => ({
            ...prev,
            [activeAssessmentKey]: nextJd,
          }))
        }
        onAnalyzeResume={handleAnalyzeResumeAssessment}
        onRequestResumeFeedback={handleRequestResumeAssessmentFeedback}
        onAnalyzeJobMatch={handleAnalyzeJobMatchAssessment}
        onRequestJobMatchFeedback={handleRequestJobMatchAssessmentFeedback}
        onNavigateSection={handleNavigateFromRecommendation}
        onOpenDesign={() => {
          setAnalysisDrawerOpen(false);
          setDesignDrawerOpen(true);
        }}
        onImproveSummary={() => {
          setAnalysisDrawerOpen(false);
          dispatch({ type: "SET_ACTIVE_SECTION", sectionKey: "summary" });
          if (viewPreference === "preview") {
            setViewPreference(canSplit ? "split" : "editor");
          }
          openAiImproveTarget({ sectionKey: "summary", fieldType: "summary" });
        }}
      />

      <UnsavedChangesDialog
        open={returnToListPending || blocker.state === "blocked"}
        saving={state.saving}
        errorMessage={pendingNavError}
        onStay={handleUnsavedStay}
        onDiscard={handleUnsavedDiscard}
        onSaveAndContinue={handleUnsavedSaveAndContinue}
      />

      <RevisionConflictModal
        conflict={state.conflict}
        localRevision={state.revision}
        reloading={reloadingConflict}
        onKeepLocalDraft={() => dispatch({ type: "DISMISS_CONFLICT" })}
        onConfirmReloadServer={handleConfirmReloadConflict}
      />

      <ConfirmDeleteModal
        target={confirmTarget}
        busy={false}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          if (confirmTarget?.onConfirm) confirmTarget.onConfirm();
          setConfirmTarget(null);
        }}
      />

      <AiImproveModal
        open={aiModal.open}
        target={aiModal.target}
        targetStatus={
          aiModal.open && aiModal.target
            ? resolveTargetFieldValue(draft, aiModal.target, state.bulletKeys)
            : { exists: false, currentText: "" }
        }
        originalSnapshot={aiModal.originalSnapshot}
        selectedAction={aiModal.selectedAction}
        includeContext={aiModal.includeContext}
        optionalContextSnippet={
          aiModal.open && aiModal.target
            ? buildOptionalEntryContext(
                draft,
                aiModal.target,
                getSectionHeading(aiModal.target.customSectionId || aiModal.target.sectionKey)
              )
            : null
        }
        loading={aiModal.loading}
        error={aiModal.error}
        suggestion={aiModal.suggestion}
        onSelectAction={(nextAct) =>
          setAiModal((prev) => ({ ...prev, selectedAction: nextAct }))
        }
        onToggleIncludeContext={(checked) =>
          setAiModal((prev) => ({ ...prev, includeContext: checked }))
        }
        onGenerate={handleGenerateAiSuggestion}
        onApply={handleApplyAiSuggestion}
        onClose={closeAiImproveModal}
      />
    </div>
  );
}

export default ResumeBuilder;
