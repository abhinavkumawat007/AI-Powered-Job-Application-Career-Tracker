import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Award,
  Check,
  Copy,
  FileCheck2,
  Info,
  Lightbulb,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import api, { getStoredUser } from "../services/api";
import { useResumeSession } from "../context/ResumeContext";
import ResumeUploadCard from "../components/resume/ResumeUploadCard";
import { toDisplayText, toStringList } from "../lib/safeRender";
import {
  extractPriorityImprovements,
  normalizeResumeAnalysisResponse,
  saveVersionedAssessmentSummary,
} from "../lib/assessmentAdapters";
import { copyTextToClipboard } from "../lib/clipboard";
import AssessmentScoreCard from "../components/assessment/AssessmentScoreCard";
import AssessmentBreakdown from "../components/assessment/AssessmentBreakdown";
import CriterionEvidenceList from "../components/assessment/CriterionEvidenceList";
import AssessmentLimitations from "../components/assessment/AssessmentLimitations";
import AIFeedbackPanel from "../components/assessment/AIFeedbackPanel";

const CAREER_STAGE_LABELS = {
  early_career: "Early-Career / Fresher Track",
  experienced: "Experienced Track",
  uncertain: "Uncertain Career Stage (Neutral Rubric)",
};

const LEGACY_BREAKDOWN_LABELS = [
  { key: "contactInformation", label: "Contact Information", max: 10 },
  { key: "resumeSections", label: "Resume Sections", max: 15 },
  { key: "technicalSkills", label: "Technical Skills", max: 20 },
  { key: "projects", label: "Projects", max: 15 },
  { key: "experience", label: "Experience & Readiness", max: 15 },
  { key: "education", label: "Education", max: 10 },
  { key: "atsFormatting", label: "PDF Structure", max: 15 },
];

function ResumeAnalyzer() {
  const navigate = useNavigate();
  const { activeResumeFile, selectResumeFile, lastAnalysis, setLastAnalysis } =
    useResumeSession();

  const [file, setFile] = useState(activeResumeFile);
  const [analyzing, setAnalyzing] = useState(false);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [deterministicData, setDeterministicData] = useState(
    lastAnalysis?.deterministic || null
  );
  const [aiFeedback, setAiFeedback] = useState(lastAnalysis?.feedback || null);
  const [error, setError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");

  // AI Resume Content Improvement
  const [improveText, setImproveText] = useState("");
  const [includeFullContext, setIncludeFullContext] = useState(false);
  const [improving, setImproving] = useState(false);
  const [improvement, setImprovement] = useState(null);
  const [improveError, setImproveError] = useState("");
  const [copyStatus, setCopyStatus] = useState({ ok: true, message: "" });

  const abortRef = useRef(null);
  const improveAbortRef = useRef(null);
  const analyzeRequestIdRef = useRef(0);
  const improveRequestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      improveAbortRef.current?.abort();
    };
  }, []);

  const handleSelectFile = (selectedFile) => {
    analyzeRequestIdRef.current += 1;
    abortRef.current?.abort();
    setFile(selectedFile);
    selectResumeFile(selectedFile);
    setDeterministicData(null);
    setAiFeedback(null);
    setError("");
    setFeedbackError("");
    setAnalyzing(false);
    setLoadingFeedback(false);
  };

  const fetchAiFeedback = async (detData, requestId, signal) => {
    if (!detData?.resumeContext) return;

    setLoadingFeedback(true);
    setFeedbackError("");

    try {
      const feedbackResponse = await api.post(
        "/api/resume/feedback",
        {
          resumeText: detData.resumeContext,
          atsScore: detData.legacyAtsScore ?? 0,
          atsBreakdown: detData.legacyAtsBreakdown || {},
          skills: detData.skills,
          profileTrack: detData.legacyProfileTrack,
          structuredFactsToken: detData.structuredFactsToken || null,
        },
        { signal }
      );

      if (requestId !== analyzeRequestIdRef.current) return;

      const rawFb = feedbackResponse.data?.feedback;
      if (!rawFb || typeof rawFb !== "object") {
        throw new Error("Invalid AI feedback response shape.");
      }

      const normalized = {
        summary: toDisplayText(rawFb.summary),
        strengths: toStringList(rawFb.strengths),
        weaknesses: toStringList(rawFb.weaknesses),
        missingSkills: toStringList(rawFb.missingSkills),
        suggestions: toStringList(rawFb.suggestions),
        provider: toDisplayText(rawFb.provider, "AI"),
        isFallback: Boolean(rawFb.isFallback),
      };

      setAiFeedback(normalized);
      setLastAnalysis({
        deterministic: detData,
        feedback: normalized,
      });
    } catch (err) {
      if (
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        requestId !== analyzeRequestIdRef.current
      ) {
        return;
      }
      setFeedbackError(
        err.response?.data?.message ||
          "AI qualitative feedback could not be loaded. Deterministic results remain available."
      );
    } finally {
      if (requestId === analyzeRequestIdRef.current) {
        setLoadingFeedback(false);
      }
    }
  };

  const handleAnalyze = async () => {
    if (analyzing || loadingFeedback) return;

    if (!file) {
      setError("Please upload your resume first.");
      return;
    }

    const requestId = ++analyzeRequestIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setAnalyzing(true);
      setError("");
      setFeedbackError("");
      setDeterministicData(null);
      setAiFeedback(null);

      const formData = new FormData();
      formData.append("resume", file);

      const response = await api.post(
        "/api/resume/analyze?mode=deterministic",
        formData,
        { signal: controller.signal }
      );

      if (requestId !== analyzeRequestIdRef.current) return;

      const result = response.data?.analysis;
      const normalizedDet = normalizeResumeAnalysisResponse(result);
      if (!normalizedDet) {
        throw new Error("Invalid analysis response from server.");
      }

      setDeterministicData(normalizedDet);
      setLastAnalysis({
        deterministic: normalizedDet,
        feedback: null,
      });

      // Preserve existing Dashboard legacy key cleanly without replacing with new engines
      const storedUser = getStoredUser() || {};
      if (typeof normalizedDet.legacyAtsScore === "number") {
        const resumeScoreKey = storedUser.id
          ? `resumeScore_${storedUser.id}`
          : "resumeScore";
        localStorage.setItem(
          resumeScoreKey,
          String(normalizedDet.legacyAtsScore)
        );
      }
      saveVersionedAssessmentSummary(storedUser.id, normalizedDet);

      setAnalyzing(false);
      await fetchAiFeedback(normalizedDet, requestId, controller.signal);
    } catch (err) {
      if (
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        requestId !== analyzeRequestIdRef.current
      ) {
        return;
      }

      // Preserve structured unreadable/insufficient diagnostics if backend returned 400 payload
      const errData = err.response?.data;
      if (errData && (errData.atsCompatibility || errData.resumeQuality)) {
        const partialDet = normalizeResumeAnalysisResponse({
          atsCompatibility: errData.atsCompatibility,
          resumeQuality: errData.resumeQuality,
          skills: [],
        });
        if (partialDet) {
          setDeterministicData(partialDet);
        }
      }

      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to analyze resume."
      );
      setAnalyzing(false);
    }
  };

  const handleRetryFeedback = async () => {
    if (!deterministicData || loadingFeedback) return;
    const requestId = ++analyzeRequestIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await fetchAiFeedback(deterministicData, requestId, controller.signal);
  };

  const handleImproveResume = async () => {
    if (improving) return;

    if (!improveText.trim()) {
      setImproveError("Enter a resume section or bullet point first.");
      return;
    }

    const requestId = ++improveRequestIdRef.current;
    improveAbortRef.current?.abort();
    const controller = new AbortController();
    improveAbortRef.current = controller;

    try {
      setImproving(true);
      setImproveError("");
      setImprovement(null);
      setCopyStatus({ ok: true, message: "" });

      const response = await api.post(
        "/api/resume-improve/improve",
        {
          section: improveText,
          includeFullContext,
          ...(includeFullContext && deterministicData?.resumeContext
            ? { resumeText: deterministicData.resumeContext }
            : {}),
        },
        { signal: controller.signal }
      );

      if (requestId !== improveRequestIdRef.current) return;

      const rawResult = response.data?.result;
      if (!rawResult || typeof rawResult !== "object") {
        throw new Error("Invalid improvement response.");
      }

      setImprovement({
        original: toDisplayText(rawResult.original, improveText.trim()),
        improved: toDisplayText(rawResult.improved),
        changes: toStringList(rawResult.changes),
        provider: toDisplayText(rawResult.provider, "AI"),
      });
    } catch (err) {
      if (
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        requestId !== improveRequestIdRef.current
      ) {
        return;
      }
      setImproveError(
        err.response?.data?.message ||
          "Failed to improve resume. Please try again shortly."
      );
    } finally {
      if (requestId === improveRequestIdRef.current) {
        setImproving(false);
      }
    }
  };

  const handleCopyImproved = async () => {
    if (!improvement?.improved) return;
    const res = await copyTextToClipboard(improvement.improved);
    setCopyStatus(res);
    setTimeout(() => {
      setCopyStatus({ ok: true, message: "" });
    }, 2400);
  };

  const atsCompat = deterministicData?.atsCompatibility;
  const resumeQual = deterministicData?.resumeQuality;

  return (
    <div className="min-w-0 space-y-8">
      {/* Page Title */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <FileCheck2 size={19} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-[var(--text-muted)]">Resume Studio</p>
              <h1 className="truncate text-2xl font-semibold tracking-tight">
                Resume Analyzer
              </h1>
            </div>
          </div>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
            Upload your PDF resume for two independent beta assessments: Parse
            Readiness (structural parseability and hyperlinks) and Resume
            Quality, paired with optional AI qualitative feedback.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/job-matcher")}
          className="inline-flex w-fit shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
        >
          Compare against a job
          <ArrowRight size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Upload Section */}
      <ResumeUploadCard
        file={file}
        sessionFile={activeResumeFile}
        onFileSelect={handleSelectFile}
        title="Upload your resume for assessment"
        description="Evaluate Parse Readiness (Beta) independently from content strength and career-stage quality."
        error={error}
        onValidationError={setError}
      >
        {file && (
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing || loadingFeedback}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles size={17} aria-hidden="true" />
            {analyzing
              ? "Extracting & Scoring..."
              : loadingFeedback
                ? "Loading AI Feedback..."
                : "Analyze Resume"}
          </button>
        )}
      </ResumeUploadCard>

      {/* Step 1: Two Independent Deterministic Assessment Cards */}
      {deterministicData && (
        <section className="space-y-6">
          {!deterministicData.isLegacyOnly ? (
            <div className="grid items-start gap-6 xl:grid-cols-2">
              {atsCompat && (
                <AssessmentScoreCard
                  title="Parse Readiness (Beta)"
                  subtitle="Beta internal heuristic for PDF text extraction, headings, contacts, hyperlinks, and dates"
                  version={atsCompat.version}
                  score={atsCompat.score}
                  scoreRange={atsCompat.scoreRange}
                  isBetaHeuristic={atsCompat.isBetaHeuristic}
                  heuristicDisclosure={atsCompat.heuristicDisclosure}
                  assessmentStatus={atsCompat.assessmentStatus}
                  assessmentCoverage={atsCompat.assessmentCoverage}
                  rawCoverage={atsCompat.rawCoverage}
                  minCoverageThreshold={atsCompat.minCoverageThreshold}
                  totals={atsCompat.totals}
                  methodologyNote={atsCompat.methodologyNote}
                  icon={ShieldCheck}
                  headerSlot={
                    !atsCompat.criticalExtractionPassed ? (
                      <div className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]">
                        <AlertCircle size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                        <span>
                          Critical text extraction check did not pass; parseability score is withheld.
                        </span>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Measures machine readability only (beta internal heuristic) — not a guarantee of commercial ATS or recruiter acceptance.
                      </p>
                    )
                  }
                >
                  {(() => {
                    const priorities = extractPriorityImprovements(atsCompat, 3);
                    return priorities.length > 0 ? (
                      <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Priority Improvements
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs leading-5 text-[var(--text-secondary)]">
                          {priorities.map((p) => (
                            <li key={p.id}>
                              • <span className="font-medium text-[var(--text-primary)]">{p.label}:</span>{" "}
                              {p.text}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null;
                  })()}
                  <AssessmentBreakdown items={atsCompat.breakdown} />
                  <CriterionEvidenceList
                    checks={atsCompat.checks}
                    title="Structural Criteria & Parseability Evidence"
                    defaultExpanded={false}
                  />
                  <AssessmentLimitations
                    unverifiedItems={atsCompat.unverifiedProperties}
                    informationalWarnings={atsCompat.informationalWarnings}
                    recommendations={atsCompat.recommendations}
                    coverageNote={atsCompat.coverageNote}
                    title="Unverified Layout Properties, Warnings & Parse Fixes"
                    defaultExpanded={false}
                  />
                </AssessmentScoreCard>
              )}

              {resumeQual && (
                <AssessmentScoreCard
                  title="Resume Quality (Beta)"
                  subtitle="Role-independent beta heuristic for content clarity, practical skill evidence, outcomes, and qualifications"
                  version={resumeQual.version}
                  score={resumeQual.score}
                  scoreRange={resumeQual.scoreRange}
                  isBetaHeuristic={resumeQual.isBetaHeuristic}
                  heuristicDisclosure={resumeQual.heuristicDisclosure}
                  assessmentStatus={resumeQual.assessmentStatus}
                  assessmentCoverage={resumeQual.assessmentCoverage}
                  rawCoverage={resumeQual.rawCoverage}
                  minCoverageThreshold={resumeQual.minCoverageThreshold}
                  totals={resumeQual.totals}
                  methodologyNote={resumeQual.methodologyNote}
                  emptyReason={resumeQual.meaningfulContentGate?.reason}
                  icon={Award}
                  headerSlot={
                    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-secondary)]">
                          Detected Career Stage
                        </span>
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                          {CAREER_STAGE_LABELS[resumeQual.careerStage?.stage] ||
                            resumeQual.careerStage?.stage}
                        </span>
                      </div>
                      {resumeQual.careerStage?.reason && (
                        <p className="mt-1.5 leading-5 text-[var(--text-muted)]">
                          {resumeQual.careerStage.reason}
                        </p>
                      )}
                      {resumeQual.careerStage?.uncertaintyReason && (
                        <p className="mt-1 text-[var(--warning)]">
                          Uncertainty note: {resumeQual.careerStage.uncertaintyReason}
                        </p>
                      )}
                    </div>
                  }
                >
                  {(() => {
                    const priorities = extractPriorityImprovements(resumeQual, 3);
                    return priorities.length > 0 ? (
                      <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Priority Improvements
                        </p>
                        <ul className="mt-1.5 space-y-1 text-xs leading-5 text-[var(--text-secondary)]">
                          {priorities.map((p) => (
                            <li key={p.id}>
                              • <span className="font-medium text-[var(--text-primary)]">{p.label}:</span>{" "}
                              {p.text}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null;
                  })()}
                  <AssessmentBreakdown items={resumeQual.breakdown} />
                  <CriterionEvidenceList
                    checks={resumeQual.checks}
                    title="Content Criteria, Evidence & Tips"
                    defaultExpanded={false}
                  />
                  <AssessmentLimitations
                    unverifiedItems={resumeQual.unverifiedCriteria}
                    inapplicableItems={resumeQual.inapplicableCriteria}
                    limitations={resumeQual.limitations}
                    informationalWarnings={resumeQual.informationalWarnings}
                    recommendations={resumeQual.recommendations}
                    coverageNote={resumeQual.coverageNote}
                    title="Inapplicable Rules, Limitations & Content Improvements"
                    defaultExpanded={false}
                  />
                </AssessmentScoreCard>
              )}
            </div>
          ) : (
            /* Explicit Legacy Compatibility Fallback */
            <div className="rounded-2xl border border-amber-500/30 bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">
                    {deterministicData.legacyScoreType} (Legacy Mode)
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Detailed Parse Readiness (Beta) and Resume Quality (Beta) assessments
                    were not returned by the server response.
                  </p>
                </div>
                <span className="rounded-full border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-1 text-xs font-medium text-[var(--warning)]">
                  Legacy Readiness Score
                </span>
              </div>

              <div className="mt-4 flex items-baseline">
                <span className="text-4xl font-semibold">
                  {deterministicData.legacyAtsScore ?? "N/A"}
                </span>
                {typeof deterministicData.legacyAtsScore === "number" && (
                  <span className="ml-1 text-base text-[var(--text-muted)]">
                    /100
                  </span>
                )}
              </div>

              {deterministicData.legacyScoreDisclaimer && (
                <p className="mt-3 flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                  <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>{deterministicData.legacyScoreDisclaimer}</span>
                </p>
              )}

              {deterministicData.legacyAtsBreakdown && (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {LEGACY_BREAKDOWN_LABELS.map(({ key, label, max }) => {
                    const val = Number(
                      deterministicData.legacyAtsBreakdown[key] ?? 0
                    );
                    return (
                      <div
                        key={key}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs"
                      >
                        <div className="flex justify-between">
                          <span className="text-[var(--text-secondary)]">
                            {label}
                          </span>
                          <span className="font-semibold">
                            {val}/{max}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Detected Canonical Technical Skills */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
            <h3 className="font-semibold">Detected Canonical Technical Skills</h3>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Matched via CareerAI&apos;s canonical boundary-safe skill dictionary;
              unlisted technologies remain unpenalized.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {deterministicData.skills.length > 0 ? (
                deterministicData.skills.map((skill, index) => (
                  <span
                    key={index}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--text-secondary)]"
                  >
                    {skill}
                  </span>
                ))
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  No canonical dictionary skills matched in extracted text.
                </p>
              )}
            </div>
          </div>

          {/* Step 2: Independent AI Qualitative Commentary */}
          <AIFeedbackPanel
            title="AI Resume Commentary & Suggestions"
            subtitle="Advisory qualitative review — deterministic ATS Compatibility and Resume Quality scores remain unchanged."
            loading={loadingFeedback}
            error={feedbackError}
            feedback={aiFeedback}
            onRetry={handleRetryFeedback}
            sections={
              aiFeedback
                ? [
                    {
                      key: "strengths",
                      title: "Observed Strengths",
                      items: aiFeedback.strengths,
                      emptyText: "No specific strengths highlighted.",
                    },
                    {
                      key: "weaknesses",
                      title: "Areas to Strengthen",
                      items: aiFeedback.weaknesses,
                      emptyText: "No structural weaknesses highlighted.",
                    },
                    {
                      key: "suggestions",
                      title: "Actionable Writing Suggestions",
                      items: aiFeedback.suggestions,
                      allowCopy: true,
                      emptyText: "No additional suggestions returned.",
                    },
                    {
                      key: "missingSkills",
                      title: "Complementary Skills to Explore",
                      items: aiFeedback.missingSkills,
                      emptyText: "None suggested.",
                    },
                  ]
                : []
            }
          />
        </section>
      )}

      {/* AI Resume Content Improvement */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Sparkles size={18} aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-semibold">AI Resume Content Improvement</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Rewrite a resume bullet or section for clarity while preserving
              your original facts and metric placeholders.
            </p>
          </div>
        </div>

        <div className="mt-5">
          <label htmlFor="improve-resume-input" className="text-sm font-medium">
            Selected Resume Text
          </label>
          <textarea
            id="improve-resume-input"
            value={improveText}
            onChange={(event) => setImproveText(event.target.value)}
            placeholder="Paste a resume bullet, project description, or experience section..."
            className="mt-2 min-h-32 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
          />

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={includeFullContext}
              onChange={(event) => setIncludeFullContext(event.target.checked)}
              disabled={!deterministicData?.resumeContext}
              className="h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
            />
            <span>
              Include uploaded resume context for factual cross-checking{" "}
              {!deterministicData?.resumeContext
                ? "(analyze a resume first to enable; selected-text-only by default)"
                : "(optional — off by default for selected-text-only rewriting)"}
            </span>
          </label>
        </div>

        {improveError && (
          <p role="alert" className="mt-3 text-sm text-[var(--error)]">
            {improveError}
          </p>
        )}

        <button
          type="button"
          onClick={handleImproveResume}
          disabled={improving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={17} aria-hidden="true" />
          {improving ? "Improving Resume..." : "Improve With AI"}
        </button>

        {improvement && (
          <div className="mt-6 space-y-6 border-t border-[var(--border)] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--text-muted)]">
                Rewritten Result
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]">
                  AI: {improvement.provider}
                </span>
                <button
                  type="button"
                  onClick={handleCopyImproved}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                >
                  {copyStatus.message && copyStatus.ok ? (
                    <>
                      <Check size={13} aria-hidden="true" className="text-[var(--success)]" />
                      <span>Copied Improved Text</span>
                    </>
                  ) : (
                    <>
                      <Copy size={13} aria-hidden="true" />
                      <span>Copy Improved Text</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {copyStatus.message && (
              <p
                role="status"
                aria-live="polite"
                className={`text-xs ${
                  copyStatus.ok ? "text-[var(--success)]" : "text-[var(--error)]"
                }`}
              >
                {copyStatus.message}
              </p>
            )}

            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                <h3 className="font-semibold">Original</h3>
                <p className="mt-3 break-words whitespace-pre-wrap text-sm leading-7 text-[var(--text-muted)]">
                  {improvement.original}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                <h3 className="font-semibold">AI Improved</h3>
                <p className="mt-3 break-words whitespace-pre-wrap text-sm leading-7 text-[var(--text-primary)]">
                  {improvement.improved}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
              <div className="flex items-center gap-2">
                <Lightbulb size={18} aria-hidden="true" className="text-[var(--accent)]" />
                <h3 className="font-semibold">What Changed</h3>
              </div>

              <div className="mt-4 space-y-3">
                {improvement.changes.length > 0 ? (
                  improvement.changes.map((change, index) => (
                    <div key={index} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-xs font-medium">
                        {index + 1}
                      </span>
                      <p className="min-w-0 break-words text-sm leading-6 text-[var(--text-secondary)]">
                        {change}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No detailed changes available.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default ResumeAnalyzer;
