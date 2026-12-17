import { useEffect, useRef, useState } from "react";
import {
  Briefcase,
  Clock,
  GitCompareArrows,
  GraduationCap,
  Sparkles,
} from "lucide-react";
import api from "../services/api";
import { useResumeSession } from "../context/ResumeContext";
import ResumeUploadCard from "../components/resume/ResumeUploadCard";
import SaveApplicationModal from "../components/resume/SaveApplicationModal";
import { toDisplayText, toStringList } from "../lib/safeRender";
import { normalizeJobMatchResponse } from "../lib/assessmentAdapters";
import AssessmentScoreCard from "../components/assessment/AssessmentScoreCard";
import AssessmentBreakdown from "../components/assessment/AssessmentBreakdown";
import CriterionEvidenceList from "../components/assessment/CriterionEvidenceList";
import AssessmentLimitations from "../components/assessment/AssessmentLimitations";
import EligibilityStatusCard from "../components/assessment/EligibilityStatusCard";
import RequirementGroupCard from "../components/assessment/RequirementGroupCard";
import AIFeedbackPanel from "../components/assessment/AIFeedbackPanel";

function formatMonthsSummary(months) {
  const m = Number(months || 0);
  if (m <= 0) return "0 months";
  const yrs = Math.floor(m / 12);
  const rem = m % 12;
  if (yrs === 0) return `${m} mo`;
  if (rem === 0) return `${yrs} yr (${m} mo)`;
  return `${yrs} yr ${rem} mo (${m} mo)`;
}

/**
 * Conservatively extracts explicit job header fields (role/company) if clearly formatted
 * on the first lines of a JD; never pre-populates assessment commentary or resume snippets.
 */
function extractBasicJobDetails(jdText) {
  const lines = String(jdText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);

  let role = "";
  let company = "";

  for (const line of lines) {
    const roleMatch = line.match(/^(?:role|position|job\s+title|title)\s*:\s*(.+)$/i);
    if (roleMatch && !role) role = roleMatch[1].trim().slice(0, 100);

    const compMatch = line.match(/^(?:company|organization|employer)\s*:\s*(.+)$/i);
    if (compMatch && !company) company = compMatch[1].trim().slice(0, 100);
  }

  return role || company ? { role, company } : null;
}

function JobMatcher() {
  const {
    activeResumeFile,
    selectResumeFile,
    getSessionEpoch,
    registerAbortCallback,
  } = useResumeSession();

  const [file, setFile] = useState(activeResumeFile);
  const [jobDescription, setJobDescription] = useState("");
  const [matching, setMatching] = useState(false);
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [deterministicMatch, setDeterministicMatch] = useState(null);
  const [aiFeedback, setAiFeedback] = useState(null);
  const [error, setError] = useState("");
  const [feedbackError, setFeedbackError] = useState("");
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");

  const abortRef = useRef(null);
  const matchRequestIdRef = useRef(0);

  useEffect(() => {
    return registerAbortCallback(() => {
      matchRequestIdRef.current += 1;
      abortRef.current?.abort();
    });
  }, [registerAbortCallback]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectFile = (selectedFile) => {
    matchRequestIdRef.current += 1;
    abortRef.current?.abort();
    setFile(selectedFile);
    selectResumeFile(selectedFile);
    setDeterministicMatch(null);
    setAiFeedback(null);
    setError("");
    setFeedbackError("");
    setSavedNotice("");
    setMatching(false);
    setLoadingFeedback(false);
  };

  const fetchAiFeedback = async (
    detData,
    jdText,
    requestId,
    signal,
    startedEpoch = getSessionEpoch()
  ) => {
    if (!detData?.resumeContext) return;

    setLoadingFeedback(true);
    setFeedbackError("");

    try {
      const assess = detData.jobMatchAssessment;
      const sanitizedContext = assess
        ? {
            score: assess.score,
            assessmentCoverage: assess.assessmentCoverage,
            eligibility: assess.eligibility
              ? {
                  status: assess.eligibility.status,
                  mismatchReasons: assess.eligibility.mismatchReasons?.slice(0, 3),
                  insufficientReasons:
                    assess.eligibility.insufficientReasons?.slice(0, 3),
                }
              : null,
          }
        : null;

      const response = await api.post(
        "/api/job-match/feedback",
        {
          resumeText: detData.resumeContext,
          jobDescription: jdText,
          requiredSkills: detData.requiredSkills,
          preferredSkills: detData.preferredSkills,
          matchedSkills: detData.matchedSkills,
          missingSkills: detData.missingSkills,
          missingTechnicalSkills: detData.missingTechnicalSkills,
          missingSoftSkills: detData.missingSoftSkills,
          missingPreferredSkills: detData.missingPreferredSkills,
          jobMatchAssessment: sanitizedContext,
          structuredFactsToken: detData.structuredFactsToken || null,
        },
        { signal }
      );

      if (
        requestId !== matchRequestIdRef.current ||
        startedEpoch !== getSessionEpoch()
      ) {
        return;
      }

      const rawFb = response.data?.feedback;
      if (!rawFb || typeof rawFb !== "object") {
        throw new Error("Invalid AI feedback response.");
      }

      setAiFeedback({
        provider: toDisplayText(rawFb.provider, "AI"),
        isFallback: Boolean(rawFb.isFallback),
        summary: toDisplayText(rawFb.summary, "No assessment available."),
        keywordGaps: toStringList(rawFb.keywordGaps),
        recommendations: toStringList(rawFb.recommendations),
      });
    } catch (err) {
      if (
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        requestId !== matchRequestIdRef.current
      ) {
        return;
      }
      setFeedbackError(
        err.response?.data?.message ||
          "AI job match feedback could not be loaded. Deterministic job match results remain available."
      );
    } finally {
      if (requestId === matchRequestIdRef.current) {
        setLoadingFeedback(false);
      }
    }
  };

  const handleJobMatch = async () => {
    if (matching || loadingFeedback) return;

    if (!file) {
      setError("Please upload or select your resume first.");
      return;
    }

    if (!jobDescription.trim()) {
      setError("Please paste a job description.");
      return;
    }

    const requestId = ++matchRequestIdRef.current;
    const startedEpoch = getSessionEpoch();
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setMatching(true);
      setError("");
      setFeedbackError("");
      setSavedNotice("");
      setDeterministicMatch(null);
      setAiFeedback(null);

      const formData = new FormData();
      formData.append("resume", file);
      formData.append("jobDescription", jobDescription);

      const response = await api.post(
        "/api/job-match/match?mode=deterministic",
        formData,
        { signal: controller.signal }
      );

      if (
        requestId !== matchRequestIdRef.current ||
        startedEpoch !== getSessionEpoch()
      ) {
        return;
      }

      const raw = response.data?.result;
      const normalized = normalizeJobMatchResponse(raw);
      if (!normalized) {
        throw new Error("Invalid job match response from server.");
      }

      setDeterministicMatch(normalized);
      setMatching(false);

      await fetchAiFeedback(
        normalized,
        jobDescription,
        requestId,
        controller.signal,
        startedEpoch
      );
    } catch (err) {
      if (
        err?.name === "CanceledError" ||
        err?.code === "ERR_CANCELED" ||
        requestId !== matchRequestIdRef.current
      ) {
        return;
      }

      const errData = err.response?.data;
      if (errData?.jobMatchAssessment) {
        const partial = normalizeJobMatchResponse({
          jobMatchAssessment: errData.jobMatchAssessment,
        });
        if (partial) setDeterministicMatch(partial);
      }

      setError(
        err.response?.data?.message ||
          err.message ||
          "Failed to analyze job match."
      );
      setMatching(false);
    }
  };

  const handleRetryFeedback = async () => {
    if (!deterministicMatch || loadingFeedback) return;
    const requestId = ++matchRequestIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    await fetchAiFeedback(
      deterministicMatch,
      jobDescription,
      requestId,
      controller.signal
    );
  };

  const assessment = deterministicMatch?.jobMatchAssessment;
  const reqSummary = assessment?.requiredSkillsSummary;
  const requiredReqs = (assessment?.requirementEvidence || []).filter(
    (r) => r.priority !== "preferred" && r.status !== "Unverified"
  );
  const preferredReqs = (assessment?.requirementEvidence || []).filter(
    (r) => r.priority === "preferred" && r.status !== "Unverified"
  );
  const unverifiedReqs = (assessment?.requirementEvidence || []).filter(
    (r) => r.status === "Unverified"
  );

  const nonSkillCriteria = (assessment?.criteria || []).filter(
    (c) =>
      c.id !== "req_technical_skills" && c.id !== "pref_skills_alignment"
  );

  const expSummary = assessment?.experienceSummary;

  return (
    <div className="min-w-0 space-y-8">
      {/* Page Title */}
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <GitCompareArrows size={19} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[var(--text-muted)]">Resume Studio</p>
            <h1 className="truncate text-2xl font-semibold tracking-tight">
              Job Matcher
            </h1>
          </div>
        </div>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Compare your resume against a job description to inspect deterministic
          requirement alignment, independent mandatory eligibility, duration &amp;
          qualification evidence, and optional AI gap guidance.
        </p>
      </div>

      {/* Step 1: Resume Selection */}
      <ResumeUploadCard
        file={file}
        sessionFile={activeResumeFile}
        onFileSelect={handleSelectFile}
        title="Select or upload your resume"
        description="Choose your active session PDF or upload a resume tailored to this role."
        onValidationError={setError}
      />

      {/* Step 2: Job Description Input */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
        <div>
          <label htmlFor="target-jd-textarea" className="font-semibold">
            Target Job Description
          </label>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Paste the job requirements, qualifications, and responsibilities.
            Company culture and benefits text is filtered automatically.
          </p>
        </div>

        <textarea
          id="target-jd-textarea"
          value={jobDescription}
          onChange={(event) => setJobDescription(event.target.value)}
          placeholder="Paste the job description here..."
          className="mt-4 min-h-48 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
        />

        {error && (
          <p role="alert" className="mt-3 text-sm text-[var(--error)]">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleJobMatch}
          disabled={matching || loadingFeedback}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={17} aria-hidden="true" />
          {matching
            ? "Evaluating Job Match..."
            : loadingFeedback
              ? "Loading AI Insights..."
              : "Analyze Job Match"}
        </button>
      </section>

      {/* Deterministic Results */}
      {deterministicMatch && (
        <section className="space-y-6">
          {/* Save Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {savedNotice ? (
              <p
                role="status"
                aria-live="polite"
                className="text-sm font-medium text-[var(--success)]"
              >
                {savedNotice}
              </p>
            ) : (
              <span className="text-xs text-[var(--text-muted)]">
                Job Match Relevance (Beta) is evaluated independently from Parse Readiness
                and Resume Quality.
              </span>
            )}

            <button
              type="button"
              onClick={() => setShowSaveModal(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] sm:w-auto"
            >
              <Briefcase size={16} aria-hidden="true" />
              Add to Applications
            </button>
          </div>

          {!deterministicMatch.isLegacyOnly && assessment ? (
            <>
              {/* Score + Prominent Independent Mandatory Eligibility */}
              <AssessmentScoreCard
                title="Job Match Relevance (Beta)"
                subtitle="Beta internal relevance heuristic across skills, practical experience, qualifications, responsibilities, and soft skills"
                version={assessment.version}
                score={assessment.score}
                scoreRange={assessment.scoreRange}
                isBetaHeuristic={assessment.isBetaHeuristic}
                heuristicDisclosure={assessment.heuristicDisclosure}
                assessmentStatus={assessment.assessmentStatus}
                assessmentCoverage={assessment.assessmentCoverage}
                rawCoverage={assessment.rawCoverage}
                minCoverageThreshold={assessment.minCoverageThreshold}
                totals={assessment.totals}
                unverifiedItems={assessment.unverifiedRequirements}
                methodologyNote={assessment.methodologyNote}
                icon={GitCompareArrows}
                headerSlot={
                  assessment.isSparseJd ? (
                    <div className="rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-2 text-xs text-[var(--warning)]">
                      Sparse job description: high coverage reflects only narrow
                      explicitly stated criteria, not full job suitability.
                    </div>
                  ) : null
                }
              >
                <div className="mt-5">
                  <EligibilityStatusCard
                    eligibility={assessment.eligibility}
                    matchScore={assessment.score}
                  />
                </div>

                <AssessmentBreakdown
                  items={assessment.breakdown}
                  title="Weighted Category Breakdown"
                />

                <CriterionEvidenceList
                  checks={nonSkillCriteria}
                  title="Experience, Qualification, Responsibility & Soft-Skill Checks"
                />

                <AssessmentLimitations
                  unverifiedItems={assessment.unverifiedRequirements}
                  inapplicableItems={assessment.inapplicableCategories}
                  limitations={assessment.limitations}
                  recommendations={assessment.recommendations}
                  coverageNote={assessment.coverageNote}
                  title="Unverified Items, Not-Applicable Categories & Disclosures"
                />
              </AssessmentScoreCard>

              {/* Experience & Qualification Evidence Summary */}
              {expSummary && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-[var(--text-primary)]">
                      <Clock size={17} aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-semibold text-[var(--text-primary)]">
                        Experience &amp; Qualification Evidence
                      </h2>
                      <p className="text-xs text-[var(--text-muted)]">
                        Parsed strictly from resume timelines without inferring
                        missing dates or graduation-year duration.
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <MetricBox
                      label="Relevant Professional Exp"
                      value={formatMonthsSummary(
                        expSummary.relevantProfessionalMonths
                      )}
                      note="Overlap-merged, excluding unrelated jobs"
                    />
                    <MetricBox
                      label="Total Professional Exp"
                      value={formatMonthsSummary(expSummary.totalProfessionalMonths)}
                      note="Non-internship roles"
                    />
                    <MetricBox
                      label="Internships"
                      value={formatMonthsSummary(expSummary.internshipMonths)}
                      note="Counted if explicitly accepted by JD"
                    />
                    <MetricBox
                      label="Freelance / Contract"
                      value={formatMonthsSummary(expSummary.freelanceMonths)}
                      note="Included in relevant professional work"
                    />
                    <MetricBox
                      label="Research Experience"
                      value={formatMonthsSummary(expSummary.researchMonths)}
                      note="Academic or industry research roles"
                    />
                    <MetricBox
                      label="Projects Duration"
                      value={formatMonthsSummary(expSummary.projectMonths)}
                      note="Separated from employment duration"
                    />
                  </div>

                  {(expSummary.hasMissingRelevantDates ||
                    expSummary.hasYearOnlyRelevantDates) && (
                    <div className="mt-4 flex flex-wrap gap-3 text-xs">
                      {expSummary.hasMissingRelevantDates && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-1.5 text-[var(--warning)]">
                          <GraduationCap size={14} aria-hidden="true" />
                          Missing dates on one or more relevant work entries
                        </span>
                      )}
                      {expSummary.hasYearOnlyRelevantDates && (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-[var(--info-soft)] px-3 py-1.5 text-[var(--info)]">
                          Year-only dates present — duration bounds reported conservatively
                        </span>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Requirement Groups: Required / Preferred / Unverified */}
              {assessment.requirementEvidence.length > 0 && (
                <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-semibold text-[var(--text-primary)]">
                        Requirement Groups &amp; Supporting Evidence
                      </h2>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        Satisfied OR / minimum-count alternatives never penalize unused
                        options as missing requirements.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="rounded-full border border-emerald-500/30 bg-[var(--success-soft)] px-2.5 py-0.5 text-[var(--success)]">
                        {assessment.requirementEvidence.filter((r) => r.status === "Matched").length} Matched
                      </span>
                      <span className="rounded-full border border-amber-500/30 bg-[var(--warning-soft)] px-2.5 py-0.5 text-[var(--warning)]">
                        {assessment.requirementEvidence.filter((r) => String(r.status).includes("Partially")).length} Partial
                      </span>
                      <span className="rounded-full border border-red-500/30 bg-[var(--error-soft)] px-2.5 py-0.5 text-[var(--error)]">
                        {assessment.requirementEvidence.filter((r) => String(r.status).includes("Missing")).length} Missing
                      </span>
                    </div>
                  </div>

                  {requiredReqs.length > 0 && (
                    <div className="mt-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                          Required Technical Skill Groups ({requiredReqs.length})
                        </h3>
                        {reqSummary && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[var(--text-secondary)]">
                              Presence: {reqSummary.groupsWithDetectedEvidence}/{reqSummary.totalRequiredGroups}
                            </span>
                            <span className="rounded-full border border-emerald-500/30 bg-[var(--success-soft)] px-2.5 py-0.5 text-[var(--success)]">
                              {reqSummary.practicalEvidenceGroups} Practical
                            </span>
                            <span className="rounded-full border border-blue-500/30 bg-[var(--info-soft)] px-2.5 py-0.5 text-[var(--info)]">
                              {reqSummary.declarationOnlyGroups} Declared-only
                            </span>
                            {reqSummary.weightedScorePercent !== null && (
                              <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-medium text-[var(--text-primary)]">
                                Weighted Evidence: {reqSummary.weightedScorePercent}%
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="grid items-start gap-3 lg:grid-cols-2">
                        {requiredReqs.map((req) => (
                          <RequirementGroupCard key={req.id} requirement={req} />
                        ))}
                      </div>
                    </div>
                  )}

                  {preferredReqs.length > 0 && (
                    <div className="mt-6 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        Preferred / Optional Skill Groups ({preferredReqs.length})
                      </h3>
                      <div className="grid items-start gap-3 lg:grid-cols-2">
                        {preferredReqs.map((req) => (
                          <RequirementGroupCard key={req.id} requirement={req} />
                        ))}
                      </div>
                    </div>
                  )}

                  {unverifiedReqs.length > 0 && (
                    <div className="mt-6 space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--info)]">
                        Unverified / Contradictory Requirements ({unverifiedReqs.length})
                      </h3>
                      <div className="grid items-start gap-3 lg:grid-cols-2">
                        {unverifiedReqs.map((req) => (
                          <RequirementGroupCard key={req.id} requirement={req} />
                        ))}
                      </div>
                    </div>
                  )}
                </section>
              )}
            </>
          ) : (
            /* Explicit Legacy Compatibility Fallback */
            <div className="rounded-2xl border border-amber-500/30 bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">Legacy Match Score</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Detailed jobMatchAssessment payload was unavailable in this
                    response.
                  </p>
                </div>
                <span className="rounded-full border border-amber-500/30 bg-[var(--warning-soft)] px-3 py-1 text-xs font-medium text-[var(--warning)]">
                  Legacy Mode
                </span>
              </div>
              <div className="mt-4 flex items-baseline">
                <span className="text-4xl font-semibold">
                  {deterministicMatch.matchScore ?? "N/A"}
                </span>
                {typeof deterministicMatch.matchScore === "number" && (
                  <span className="ml-1 text-base text-[var(--text-muted)]">
                    /100
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Step 2: Independent AI Feedback */}
          <AIFeedbackPanel
            title="AI Job Alignment Guidance"
            subtitle="Qualitative gap analysis — never overrides deterministic scores, eligibility, or requirement groups."
            loading={loadingFeedback}
            error={feedbackError}
            feedback={aiFeedback}
            onRetry={handleRetryFeedback}
            sections={
              aiFeedback
                ? [
                    {
                      key: "keywordGaps",
                      title: "Keyword & Concept Gaps",
                      items: aiFeedback.keywordGaps,
                      emptyText: "No major keyword gaps highlighted.",
                    },
                    {
                      key: "recommendations",
                      title: "Actionable Recommendations",
                      items: aiFeedback.recommendations,
                      allowCopy: true,
                      emptyText: "No recommendations returned.",
                    },
                  ]
                : []
            }
          />
        </section>
      )}

      {showSaveModal && (
        <SaveApplicationModal
          initialValues={extractBasicJobDetails(jobDescription)}
          onClose={() => setShowSaveModal(false)}
          onSaved={() => {
            setShowSaveModal(false);
            setSavedNotice("Application saved to your tracker.");
          }}
        />
      )}
    </div>
  );
}

function MetricBox({ label, value, note }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
      <p className="text-xs text-[var(--text-muted)]">{label}</p>
      <p className="mt-1 text-base font-semibold text-[var(--text-primary)]">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{note}</p>
    </div>
  );
}

export default JobMatcher;
