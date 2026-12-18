import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { ArrowLeft, ArrowRight, Loader2 } from "lucide-react";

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

import ResumeDraftList from "../components/resumeBuilder/ResumeDraftList";
import ResumeEditorToolbar from "../components/resumeBuilder/ResumeEditorToolbar";
import ResumeSectionNav from "../components/resumeBuilder/ResumeSectionNav";
import PersonalInfoEditor from "../components/resumeBuilder/PersonalInfoEditor";
import SummaryEditor from "../components/resumeBuilder/SummaryEditor";
import TechnicalSkillsEditor from "../components/resumeBuilder/TechnicalSkillsEditor";
import RepeatableEntrySection from "../components/resumeBuilder/RepeatableEntrySection";
import SimpleEntryListEditor from "../components/resumeBuilder/SimpleEntryListEditor";
import CustomSectionsEditor from "../components/resumeBuilder/CustomSectionsEditor";
import SectionSettingsModal from "../components/resumeBuilder/SectionSettingsModal";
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
  const { getSessionEpoch, registerAbortCallback } = useResumeSession();

  const [sectionManagerOpen, setSectionManagerOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [returnToListPending, setReturnToListPending] = useState(false);
  const [pendingNavError, setPendingNavError] = useState("");
  const [reloadingConflict, setReloadingConflict] = useState(false);
  const [viewPreference, setViewPreference] = useState("auto");
  const [workspaceWidth, setWorkspaceWidth] = useState(() =>
    typeof window !== "undefined" ? Math.max(320, window.innerWidth - 320) : 1120
  );
  const workspaceRef = useRef(null);

  // Synchronous request/concurrency guards
  const savingInFlightRef = useRef(false);
  const creatingInFlightRef = useRef(false);
  const deletingInFlightRef = useRef(false);

  const activeResumeIdRef = useRef(null);
  const listRequestIdRef = useRef(0);
  const openRequestIdRef = useRef(0);
  const saveRequestIdRef = useRef(0);

  const listAbortRef = useRef(null);
  const openAbortRef = useRef(null);
  const saveAbortRef = useRef(null);
  const deleteAbortRef = useRef(null);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;

    const measure = () => {
      if (el.clientWidth > 0) setWorkspaceWidth(el.clientWidth);
    };
    measure();

    const observer = new ResizeObserver(() => measure());
    observer.observe(el);
    return () => observer.disconnect();
  }, [state.mode]);

  const dirty =
    state.mode === "editor" && isDraftDirty(state.savedResume, state.draft);

  const abortAllRequests = useCallback(() => {
    listAbortRef.current?.abort();
    openAbortRef.current?.abort();
    saveAbortRef.current?.abort();
    deleteAbortRef.current?.abort();
    listAbortRef.current = null;
    openAbortRef.current = null;
    saveAbortRef.current = null;
    deleteAbortRef.current = null;
    savingInFlightRef.current = false;
    creatingInFlightRef.current = false;
    deletingInFlightRef.current = false;
  }, []);

  const resetWorkspaceForSession = useCallback(() => {
    abortAllRequests();
    activeResumeIdRef.current = null;
    listRequestIdRef.current += 1;
    openRequestIdRef.current += 1;
    saveRequestIdRef.current += 1;
    setSectionManagerOpen(false);
    setConfirmTarget(null);
    setReturnToListPending(false);
    setPendingNavError("");
    dispatch({ type: "RESET_SESSION" });
  }, [abortAllRequests]);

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
      dispatch({
        type: "SET_VALIDATION_ERRORS",
        errors: validation.errors,
        message: validation.firstErrorMessage || "Fix validation issues before saving.",
        focusSection: validation.firstInvalidSection,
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
              isHidden={hiddenSet.has(state.activeSection)}
              errors={state.validationErrors}
              onChange={(nextEntries, errKey) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: { [state.activeSection]: nextEntries },
                  clearErrorKey: errKey,
                })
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
              onRequestConfirmRemove={requestConfirmRemove}
            />
          )}

          {customIndex !== -1 && (
            <CustomSectionsEditor
              section={customSections[customIndex]}
              sectionIndex={customIndex}
              isHidden={hiddenSet.has(customSections[customIndex].id)}
              errors={state.validationErrors}
              onChangeSection={(updatedSec, errKey) =>
                dispatch({
                  type: "UPDATE_DRAFT",
                  updater: (d) => ({
                    ...d,
                    customSections: d.customSections.map((s) =>
                      s.id === updatedSec.id ? updatedSec : s
                    ),
                  }),
                  clearErrorKey: errKey,
                })
              }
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
        onChangeViewMode={setViewPreference}
        onTitleChange={(nextTitle) =>
          dispatch({
            type: "UPDATE_DRAFT",
            updater: { title: nextTitle },
            clearErrorKey: "title",
          })
        }
        onSave={performSave}
        onBackToList={handleBackToList}
        onOpenSectionManager={() => setSectionManagerOpen(true)}
        onCheckServerRevision={handleCheckServerRevision}
        onOpenConflictModal={() => {}}
      />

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
    </div>
  );
}

export default ResumeBuilder;
