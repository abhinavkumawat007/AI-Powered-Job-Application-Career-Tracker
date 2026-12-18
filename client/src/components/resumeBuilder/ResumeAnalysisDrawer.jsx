import { useEffect, useId, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  FileSearch,
  GitCompareArrows,
  GraduationCap,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import {
  extractPriorityImprovements,
} from "../../lib/assessmentAdapters.js";
import {
  CLIENT_PDF_GENERATION_LABEL,
  computeJobDescriptionFingerprint,
  getAssessmentFreshness,
  getLocalDateKey,
  getRecommendationTargets,
} from "../../lib/resumeBuilderAssessment.js";
import AssessmentBreakdown from "../assessment/AssessmentBreakdown";
import AssessmentLimitations from "../assessment/AssessmentLimitations";
import AssessmentScoreCard from "../assessment/AssessmentScoreCard";
import CriterionEvidenceList from "../assessment/CriterionEvidenceList";
import EligibilityStatusCard from "../assessment/EligibilityStatusCard";
import RequirementGroupCard from "../assessment/RequirementGroupCard";
import AIFeedbackPanel from "../assessment/AIFeedbackPanel";

const CAREER_STAGE_LABELS = {
  early_career: "Early-Career / Fresher Track",
  experienced: "Experienced Track",
  uncertain: "Uncertain Career Stage (Neutral Rubric)",
};

function formatMonthsSummary(months) {
  const m = Number(months || 0);
  if (m <= 0) return "0 months";
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${m} mo`;
  if (rem === 0) return `${yrs} yr (${m} mo)`;
  return `${yrs} yr ${rem} mo (${m} mo)`;
}

function formatTimeLabel(isoStr) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function ActionableRecommendationsBlock({
  assessment,
  draft,
  onNavigateSection,
  onOpenDesign,
  onImproveSummary,
}) {
  const priorities = extractPriorityImprovements(assessment, 4);
  if (!priorities.length) return null;

  const canImproveSummary =
    typeof onImproveSummary === "function" &&
    Boolean(draft?.summary?.trim()) &&
    !(draft?.sectionMeta?.hiddenSections || []).includes("summary");

  return (
    <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
      <p className="text-xs font-semibold text-[var(--text-primary)]">
        Actionable Recommendations
      </p>
      <ul className="mt-2 space-y-2.5 text-xs leading-5 text-[var(--text-secondary)]">
        {priorities.map((item) => {
          const targets = getRecommendationTargets(item.id, item.text, draft);
          const showSummaryAi =
            canImproveSummary &&
            targets.some((t) => t.type === "section" && t.sectionKey === "summary");

          return (
            <li
              key={item.id}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5"
            >
              <p className="break-words">
                <span className="font-semibold text-[var(--text-primary)]">
                  {item.label}:
                </span>{" "}
                {item.text}
              </p>

              {(targets.length > 0 || showSummaryAi) && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {targets.map((target, idx) => (
                    <button
                      key={`${target.type}-${target.sectionKey || target.label}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (target.type === "design") {
                          onOpenDesign?.();
                        } else if (target.type === "section" && target.sectionKey) {
                          onNavigateSection?.(target.sectionKey);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                    >
                      {target.label}
                      <ArrowRight size={11} aria-hidden="true" />
                    </button>
                  ))}

                  {showSummaryAi && (
                    <button
                      type="button"
                      onClick={onImproveSummary}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent)] transition hover:opacity-90"
                    >
                      <Wand2 size={11} aria-hidden="true" />
                      Improve Summary with AI
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FreshnessBanner({ freshness, analyzedAt, reusedPdfBytes, onReanalyze, busy }) {
  if (!analyzedAt) return null;
  const timeText = formatTimeLabel(analyzedAt);

  if (freshness?.isOutdated) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-[var(--warning-soft)] px-3.5 py-2.5 text-xs text-[var(--warning)]"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">
              Outdated Assessment{timeText ? ` (from ${timeText})` : ""}
            </p>
            <p className="mt-0.5 opacity-95">{freshness.reasonText}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onReanalyze}
          disabled={busy}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-amber-500/40 bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
        >
          <RefreshCw size={12} className={busy ? "animate-spin" : ""} aria-hidden="true" />
          Reanalyze
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-[var(--success-soft)] px-3.5 py-2 text-xs text-[var(--success)]"
    >
      <div className="flex items-center gap-2">
        <CheckCircle2 size={14} className="shrink-0" aria-hidden="true" />
        <span>
          Current assessment{timeText ? ` · Evaluated at ${timeText}` : ""}
          {reusedPdfBytes ? " · Reused unchanged in-memory PDF bytes" : ""}
        </span>
      </div>
    </div>
  );
}

function ResumeAnalysisDrawer({
  open,
  draft,
  currentDraftFingerprint,
  resumeRecord,
  jobMatchRecord,
  jobDescriptionText,
  analyzingResume,
  resumeError,
  analyzingJobMatch,
  jobMatchError,
  returnFocusRef,
  restoreFocusOnClose = true,
  onClose,
  onChangeJobDescription,
  onAnalyzeResume,
  onRequestResumeFeedback,
  onAnalyzeJobMatch,
  onRequestJobMatchFeedback,
  onNavigateSection,
  onOpenDesign,
  onImproveSummary,
}) {
  const [activeTab, setActiveTab] = useState("resume");
  const closeButtonRef = useRef(null);
  const wasOpenRef = useRef(false);
  const resumeTabId = useId();
  const jobTabId = useId();

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (restoreFocusOnClose) {
        returnFocusRef?.current?.focus();
      }
    }
  }, [open, returnFocusRef, restoreFocusOnClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentDateKey = getLocalDateKey();
  const resumeFreshness = getAssessmentFreshness(
    resumeRecord,
    currentDraftFingerprint,
    { currentDateKey }
  );
  const jobFreshness = getAssessmentFreshness(
    jobMatchRecord,
    currentDraftFingerprint,
    {
      currentDateKey,
      currentJdFingerprint: jobMatchRecord
        ? computeJobDescriptionFingerprint(jobDescriptionText)
        : null,
    }
  );

  const resumeDet = resumeRecord?.deterministic || null;
  const atsCompat = resumeDet?.atsCompatibility || null;
  const resumeQual = resumeDet?.resumeQuality || null;

  const jmDet = jobMatchRecord?.deterministic || null;
  const jmAssess = jmDet?.jobMatchAssessment || null;
  const jmExpSummary = jmAssess?.experienceSummary || null;
  const jmNonSkillCriteria = (jmAssess?.criteria || []).filter(
    (c) => c.id !== "req_technical_skills" && c.id !== "pref_skills_alignment"
  );

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/55 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="analysis-drawer-title"
        className="fixed inset-y-0 right-0 z-50 flex max-h-[100dvh] w-full flex-col border-l border-[var(--border)] bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] sm:max-w-2xl lg:max-w-3xl"
      >
        {/* Pinned Header */}
        <div className="shrink-0 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                <FileSearch size={17} aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2
                  id="analysis-drawer-title"
                  className="truncate text-base font-semibold"
                >
                  Resume Assessment &amp; Scoring
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Uses an in-memory PDF of your visible draft without downloading or saving.
                </p>
              </div>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close resume assessment panel"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <X size={16} />
            </button>
          </div>

          {/* Assessment Mode Tabs */}
          <div
            role="tablist"
            aria-label="Resume Builder assessment views"
            className="mt-3 inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
          >
            <button
              id={resumeTabId}
              role="tab"
              type="button"
              aria-selected={activeTab === "resume"}
              onClick={() => setActiveTab("resume")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === "resume"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <ShieldCheck size={13} aria-hidden="true" />
              Parse Readiness &amp; Quality
              {resumeRecord && resumeFreshness.isOutdated && (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                  Outdated
                </span>
              )}
            </button>

            <button
              id={jobTabId}
              role="tab"
              type="button"
              aria-selected={activeTab === "jobMatch"}
              onClick={() => setActiveTab("jobMatch")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === "jobMatch"
                  ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <GitCompareArrows size={13} aria-hidden="true" />
              Job Match
              {jobMatchRecord && jobFreshness.isOutdated && (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--warning)]">
                  Outdated
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6">
          {/* Privacy & Upload Distinction Banner */}
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs leading-5 text-[var(--text-secondary)]">
            <div className="flex items-start gap-2">
              <Info size={14} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-semibold text-[var(--text-primary)]">
                  How Resume Builder Assessment Works
                </p>
                <p>
                  <span className="font-medium text-[var(--text-primary)]">{CLIENT_PDF_GENERATION_LABEL}.</span>{" "}
                  Running deterministic scoring generates an in-memory PDF of your visible sections
                  (hidden sections stay excluded) and uploads that PDF to CareerAI&apos;s backend for extraction and scoring — temporary files are deleted immediately after processing.
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Results stay in memory for this session only and do not overwrite Resume Analyzer, Dashboard summaries, or saved MongoDB drafts. Leaving or refreshing the editor clears assessment results.
                </p>
              </div>
            </div>
          </div>

          {activeTab === "resume" ? (
            <div role="tabpanel" aria-labelledby={resumeTabId} className="space-y-5">
              {/* Primary Action Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    Deterministic Resume Assessment
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Evaluates Parse Readiness ({atsCompat?.version || "ats-compatibility-v1.4.1"}) and Resume Quality ({resumeQual?.version || "resume-quality-v1.4.0"}) independently.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={onAnalyzeResume}
                  disabled={analyzingResume}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                >
                  {analyzingResume ? (
                    <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles size={15} aria-hidden="true" />
                  )}
                  {analyzingResume
                    ? "Generating PDF & Scoring..."
                    : resumeRecord
                      ? "Reanalyze Resume"
                      : "Analyze Resume"}
                </button>
              </div>

              {resumeRecord && (
                <FreshnessBanner
                  freshness={resumeFreshness}
                  analyzedAt={resumeRecord.analyzedAt}
                  reusedPdfBytes={resumeRecord.reusedPdfBytes}
                  onReanalyze={onAnalyzeResume}
                  busy={analyzingResume}
                />
              )}

              {resumeError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3.5 text-xs text-[var(--error)] sm:text-sm"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{resumeError}</span>
                </div>
              )}

              {analyzingResume && (
                <div
                  role="status"
                  aria-busy="true"
                  className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5"
                >
                  <div className="h-4 w-48 animate-pulse rounded bg-[var(--border)]" />
                  <div className="h-24 w-full animate-pulse rounded-xl bg-[var(--border)]" />
                </div>
              )}

              {resumeDet && !analyzingResume && (
                <div className="space-y-5">
                  {resumeDet.isUnavailable ? (
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Assessment Unavailable
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Parse Readiness and Resume Quality could not be completed for this draft.
                      </p>
                    </div>
                  ) : (
                    <>
                      {atsCompat && (
                        <AssessmentScoreCard
                          title="Parse Readiness (Beta)"
                          subtitle="PDF text extraction, headings, contacts, hyperlinks, and dates"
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
                          unverifiedItems={atsCompat.unverifiedProperties}
                          methodologyNote={atsCompat.methodologyNote}
                          icon={ShieldCheck}
                          headerSlot={
                            !atsCompat.criticalExtractionPassed ? (
                              <div className="flex items-start gap-2 rounded-xl border border-red-500/25 bg-[var(--error-soft)] px-3 py-2 text-xs text-[var(--error)]">
                                <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                                <span>
                                  Critical text extraction check did not pass; parseability score is withheld.
                                </span>
                              </div>
                            ) : (
                              <p className="text-xs text-[var(--text-secondary)]">
                                Measures PDF parseability only (never combined into a unified ATS score).
                              </p>
                            )
                          }
                        >
                          <ActionableRecommendationsBlock
                            assessment={atsCompat}
                            draft={draft}
                            onNavigateSection={onNavigateSection}
                            onOpenDesign={onOpenDesign}
                          />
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
                          subtitle="Content clarity, practical skill evidence, outcomes, and qualifications"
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
                          unverifiedItems={resumeQual.unverifiedCriteria}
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
                                <p className="mt-1 text-[var(--text-muted)]">
                                  {resumeQual.careerStage.reason}
                                </p>
                              )}
                            </div>
                          }
                        >
                          <ActionableRecommendationsBlock
                            assessment={resumeQual}
                            draft={draft}
                            onNavigateSection={onNavigateSection}
                            onOpenDesign={onOpenDesign}
                            onImproveSummary={onImproveSummary}
                          />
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

                      {Array.isArray(resumeDet.skills) && resumeDet.skills.length > 0 && (
                        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Detected Canonical Technical Skills ({resumeDet.skills.length})
                          </h3>
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {resumeDet.skills.map((skill) => (
                              <span
                                key={skill}
                                className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                              >
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Explicit Optional AI Qualitative Feedback */}
                      {resumeDet.resumeContext && (
                        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                                Optional AI Qualitative Feedback
                              </h3>
                              <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">
                                Sends extracted visible text and detected skills from this snapshot to CareerAI&apos;s configured external AI provider for qualitative feedback. Scores above never depend on AI.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={onRequestResumeFeedback}
                              disabled={
                                Boolean(resumeRecord?.aiLoading) ||
                                resumeFreshness.isOutdated ||
                                Boolean(resumeRecord?.aiFeedback && !resumeRecord?.aiError)
                              }
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Sparkles size={14} aria-hidden="true" />
                              {resumeRecord?.aiLoading
                                ? "Generating Feedback..."
                                : resumeFreshness.isOutdated
                                  ? "Reanalyze First"
                                  : resumeRecord?.aiFeedback
                                    ? "Feedback Loaded"
                                    : "Get AI Feedback"}
                            </button>
                          </div>

                          {resumeFreshness.isOutdated &&
                            (resumeRecord?.aiFeedback || resumeRecord?.aiLoading) && (
                              <p className="rounded-lg border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                                This AI commentary belongs to an earlier snapshot before your latest edits. Reanalyze to request updated feedback.
                              </p>
                            )}

                          <AIFeedbackPanel
                            title="AI Qualitative Commentary"
                            subtitle="Qualitative commentary only — Parse Readiness & Resume Quality scores remain deterministic."
                            loading={Boolean(resumeRecord?.aiLoading)}
                            error={resumeRecord?.aiError || ""}
                            feedback={resumeRecord?.aiFeedback || null}
                            onRetry={
                              resumeFreshness.isOutdated ? null : onRequestResumeFeedback
                            }
                            sections={
                              resumeRecord?.aiFeedback
                                ? [
                                    {
                                      key: "strengths",
                                      heading: "Key Strengths",
                                      items: resumeRecord.aiFeedback.strengths,
                                    },
                                    {
                                      key: "weaknesses",
                                      heading: "Constructive Gaps",
                                      items: resumeRecord.aiFeedback.weaknesses,
                                    },
                                    {
                                      key: "missing",
                                      heading: "Complementary Skills",
                                      items: resumeRecord.aiFeedback.missingSkills,
                                    },
                                    {
                                      key: "suggestions",
                                      heading: "Writing Suggestions",
                                      items: resumeRecord.aiFeedback.suggestions,
                                    },
                                  ]
                                : []
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div role="tabpanel" aria-labelledby={jobTabId} className="space-y-5">
              {/* Target JD Form */}
              <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="builder-job-match-jd"
                    className="text-sm font-semibold text-[var(--text-primary)]"
                  >
                    Target Job Description
                  </label>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    Evaluated independently via {jmAssess?.version || "job-match-v1.4.0"}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Analyzing Job Match uploads your generated in-memory PDF along with the job description below to CareerAI&apos;s deterministic matching endpoint.
                </p>

                <textarea
                  id="builder-job-match-jd"
                  value={jobDescriptionText}
                  onChange={(e) => onChangeJobDescription(e.target.value)}
                  rows={5}
                  placeholder="Paste the job requirements, qualifications, and responsibilities..."
                  className="w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs leading-5 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] sm:text-sm"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {jobDescriptionText.trim()
                      ? `${jobDescriptionText.trim().length} characters`
                      : "Enter a job description to enable Job Match."}
                  </span>

                  <button
                    type="button"
                    onClick={onAnalyzeJobMatch}
                    disabled={analyzingJobMatch || !jobDescriptionText.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-55 sm:text-sm"
                  >
                    {analyzingJobMatch ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <GitCompareArrows size={15} aria-hidden="true" />
                    )}
                    {analyzingJobMatch
                      ? "Evaluating Job Match..."
                      : jobMatchRecord
                        ? "Reanalyze Job Match"
                        : "Analyze Job Match"}
                  </button>
                </div>
              </div>

              {jobMatchRecord && (
                <FreshnessBanner
                  freshness={jobFreshness}
                  analyzedAt={jobMatchRecord.analyzedAt}
                  reusedPdfBytes={jobMatchRecord.reusedPdfBytes}
                  onReanalyze={onAnalyzeJobMatch}
                  busy={analyzingJobMatch || !jobDescriptionText.trim()}
                />
              )}

              {jobMatchError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-[var(--error-soft)] p-3.5 text-xs text-[var(--error)] sm:text-sm"
                >
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>{jobMatchError}</span>
                </div>
              )}

              {analyzingJobMatch && (
                <div
                  role="status"
                  aria-busy="true"
                  className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5"
                >
                  <div className="h-4 w-52 animate-pulse rounded bg-[var(--border)]" />
                  <div className="h-28 w-full animate-pulse rounded-xl bg-[var(--border)]" />
                </div>
              )}

              {jmDet && !analyzingJobMatch && (
                <div className="space-y-5">
                  {jmDet.isLegacyOnly || !jmAssess ? (
                    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Job Match Unavailable
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Job Match assessment could not be completed for this draft and job description.
                      </p>
                    </div>
                  ) : (
                    <>
                      <AssessmentScoreCard
                        title="Job Match Relevance (Beta)"
                        subtitle="Skills, practical evidence, qualifications, responsibilities, and soft skills"
                        version={jmAssess.version}
                        score={jmAssess.score}
                        scoreRange={jmAssess.scoreRange}
                        isBetaHeuristic={jmAssess.isBetaHeuristic}
                        heuristicDisclosure={jmAssess.heuristicDisclosure}
                        assessmentStatus={jmAssess.assessmentStatus}
                        assessmentCoverage={jmAssess.assessmentCoverage}
                        rawCoverage={jmAssess.rawCoverage}
                        minCoverageThreshold={jmAssess.minCoverageThreshold}
                        totals={jmAssess.totals}
                        unverifiedItems={jmAssess.unverifiedRequirements}
                        methodologyNote={jmAssess.methodologyNote}
                        icon={GitCompareArrows}
                        headerSlot={
                          jmAssess.isSparseJd ? (
                            <div className="rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                              Sparse job description: high coverage reflects only narrow explicitly stated criteria.
                            </div>
                          ) : null
                        }
                      >
                        <div className="mt-4">
                          <EligibilityStatusCard
                            eligibility={jmAssess.eligibility}
                            matchScore={jmAssess.score}
                          />
                        </div>

                        <ActionableRecommendationsBlock
                          assessment={jmAssess}
                          draft={draft}
                          onNavigateSection={onNavigateSection}
                          onOpenDesign={onOpenDesign}
                        />

                        <AssessmentBreakdown
                          items={jmAssess.breakdown}
                          title="Weighted Category Breakdown"
                        />

                        <CriterionEvidenceList
                          checks={jmNonSkillCriteria}
                          title="Experience, Qualification, Responsibility & Soft-Skill Checks"
                          defaultExpanded={false}
                        />

                        <AssessmentLimitations
                          unverifiedItems={jmAssess.unverifiedRequirements}
                          inapplicableItems={jmAssess.inapplicableCategories}
                          limitations={jmAssess.limitations}
                          recommendations={jmAssess.recommendations}
                          coverageNote={jmAssess.coverageNote}
                          title="Unverified Items, Not-Applicable Categories & Disclosures"
                          defaultExpanded={false}
                        />
                      </AssessmentScoreCard>

                      {jmExpSummary && (
                        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                            <Clock size={14} aria-hidden="true" />
                            <span>Experience &amp; Timeline Evidence Summary</span>
                          </div>
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs">
                              <p className="text-[11px] text-[var(--text-muted)]">Relevant Professional</p>
                              <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                                {formatMonthsSummary(jmExpSummary.relevantProfessionalMonths)}
                              </p>
                            </div>
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs">
                              <p className="text-[11px] text-[var(--text-muted)]">Internships</p>
                              <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                                {formatMonthsSummary(jmExpSummary.internshipMonths)}
                              </p>
                            </div>
                            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 text-xs">
                              <p className="text-[11px] text-[var(--text-muted)]">Projects Duration</p>
                              <p className="mt-0.5 font-semibold text-[var(--text-primary)]">
                                {formatMonthsSummary(jmExpSummary.projectMonths)}
                              </p>
                            </div>
                          </div>
                          {(jmExpSummary.hasMissingRelevantDates ||
                            jmExpSummary.hasYearOnlyRelevantDates) && (
                            <p className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                              <GraduationCap size={13} aria-hidden="true" />
                              Timeline dates missing or year-only in one or more entries.
                            </p>
                          )}
                        </div>
                      )}

                      {jmAssess.requirementEvidence?.length > 0 && (
                        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                            Requirement Groups ({jmAssess.requirementEvidence.length})
                          </h3>
                          <div className="space-y-2.5">
                            {jmAssess.requirementEvidence.map((req) => (
                              <RequirementGroupCard key={req.id} requirement={req} />
                            ))}
                          </div>
                        </div>
                      )}

                      {jmDet.resumeContext && (
                        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                                Optional AI Job Match Insights
                              </h3>
                              <p className="mt-0.5 text-xs leading-5 text-[var(--text-secondary)]">
                                Sends extracted visible text, skill match lists, and the analyzed job description from this snapshot to CareerAI&apos;s external AI provider.
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={onRequestJobMatchFeedback}
                              disabled={
                                Boolean(jobMatchRecord?.aiLoading) ||
                                jobFreshness.isOutdated ||
                                Boolean(jobMatchRecord?.aiFeedback && !jobMatchRecord?.aiError)
                              }
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <Sparkles size={14} aria-hidden="true" />
                              {jobMatchRecord?.aiLoading
                                ? "Generating Insights..."
                                : jobFreshness.isOutdated
                                  ? "Reanalyze First"
                                  : jobMatchRecord?.aiFeedback
                                    ? "Insights Loaded"
                                    : "Get AI Insights"}
                            </button>
                          </div>

                          {jobFreshness.isOutdated &&
                            (jobMatchRecord?.aiFeedback || jobMatchRecord?.aiLoading) && (
                              <p className="rounded-lg border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                                These AI insights belong to an earlier resume or job description snapshot. Reanalyze Job Match for updated insights.
                              </p>
                            )}

                          <AIFeedbackPanel
                            title="AI Job Match Commentary"
                            subtitle="Qualitative alignment suggestions only — match score and eligibility remain deterministic."
                            loading={Boolean(jobMatchRecord?.aiLoading)}
                            error={jobMatchRecord?.aiError || ""}
                            feedback={jobMatchRecord?.aiFeedback || null}
                            onRetry={
                              jobFreshness.isOutdated ? null : onRequestJobMatchFeedback
                            }
                            sections={
                              jobMatchRecord?.aiFeedback
                                ? [
                                    {
                                      key: "gaps",
                                      heading: "Identified Keyword Gaps",
                                      items: jobMatchRecord.aiFeedback.keywordGaps,
                                    },
                                    {
                                      key: "recs",
                                      heading: "Tailoring Recommendations",
                                      items: jobMatchRecord.aiFeedback.recommendations,
                                    },
                                  ]
                                : []
                            }
                          />
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3 sm:px-6">
          <span className="text-[11px] text-[var(--text-muted)]">
            Never auto-saves or alters your draft
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Close
          </button>
        </div>
      </aside>
    </>
  );
}

export default ResumeAnalysisDrawer;
