import { useState } from "react";
import {
  Briefcase,
  Check,
  GitCompareArrows,
  Lightbulb,
  Sparkles,
  X,
} from "lucide-react";
import api from "../services/api";
import { useResumeSession } from "../context/ResumeContext";
import ResumeUploadCard from "../components/resume/ResumeUploadCard";
import SaveApplicationModal from "../components/resume/SaveApplicationModal";

function JobMatcher() {
  const { activeResumeFile, selectResumeFile } = useResumeSession();

  const [file, setFile] = useState(activeResumeFile);
  const [jobDescription, setJobDescription] = useState("");
  const [matching, setMatching] = useState(false);
  const [jobMatch, setJobMatch] = useState(null);
  const [error, setError] = useState("");
  const [showSaveModal, setShowSaveModal] = useState(false);

  const handleSelectFile = (selectedFile) => {
    setFile(selectedFile);
    selectResumeFile(selectedFile);
    setJobMatch(null);
    setError("");
  };

  const handleJobMatch = async () => {
    if (!file) {
      setError("Please upload or select your resume first.");
      return;
    }

    if (!jobDescription.trim()) {
      setError("Please paste a job description.");
      return;
    }

    try {
      setMatching(true);
      setError("");
      setJobMatch(null);

      const formData = new FormData();
      formData.append("resume", file);
      formData.append("jobDescription", jobDescription);

      const response = await api.post("/api/job-match/match", formData);
      setJobMatch(response.data.result);
    } catch (err) {
      setError(
        err.response?.data?.message || "Failed to analyze job match."
      );
    } finally {
      setMatching(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <GitCompareArrows size={19} />
          </div>
          <div>
            <p className="text-xs text-[var(--text-muted)]">Resume Studio</p>
            <h1 className="text-2xl font-semibold tracking-tight">
              Job Matcher
            </h1>
          </div>
        </div>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Compare your resume against a target job description to measure
          compatibility, inspect skill evidence, uncover keyword gaps, and save
          matching roles directly to your tracker.
        </p>
      </div>

      {/* Step 1: Resume Selection */}
      <ResumeUploadCard
        file={file}
        sessionFile={activeResumeFile}
        onFileSelect={handleSelectFile}
        title="Select or upload your resume"
        description="Choose your current session PDF or upload a tailored resume for this role."
        onValidationError={setError}
      />

      {/* Step 2: Job Description Input */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Target Job Description</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Paste the required and preferred qualifications from the job post.
            </p>
          </div>
        </div>

        <textarea
          value={jobDescription}
          onChange={(event) => setJobDescription(event.target.value)}
          placeholder="Paste the job description here..."
          className="mt-4 min-h-48 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
        />

        {error && <p className="mt-3 text-sm text-[var(--error)]">{error}</p>}

        <button
          type="button"
          onClick={handleJobMatch}
          disabled={matching}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={17} />
          {matching ? "Analyzing Job Match..." : "Analyze Job Match"}
        </button>
      </section>

      {/* Results */}
      {jobMatch && (
        <section className="space-y-6">
          {/* Score + Assessment */}
          <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <p className="text-sm text-[var(--text-muted)]">Match Score</p>

              <div className="mt-2 flex items-baseline">
                <span className="text-5xl font-semibold">
                  {jobMatch.matchScore ?? 0}
                </span>
                <span className="ml-1 text-lg text-[var(--text-muted)]">
                  /100
                </span>
              </div>

              <div className="mt-5 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all duration-700"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, Number(jobMatch.matchScore || 0))
                    )}%`,
                  }}
                />
              </div>

              <div className="mt-4">
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)]">
                  AI: {jobMatch.provider || "Rule-based"}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <p className="text-sm font-medium">Assessment</p>
              <p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">
                {jobMatch.summary || "No assessment available."}
              </p>
            </div>
          </div>

          {/* Add to Applications */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowSaveModal(true)}
              className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
            >
              <Briefcase size={17} />
              Add to Applications
            </button>
          </div>

          {/* Breakdown */}
          {jobMatch.breakdown && (
            <div className="grid gap-6 md:grid-cols-2">
              <BreakdownCard
                title="Required Skills"
                subtitle="Core requirements"
                data={jobMatch.breakdown.required}
              />
              <BreakdownCard
                title="Preferred Skills"
                subtitle="Additional requirements"
                data={jobMatch.breakdown.preferred}
              />
            </div>
          )}

          {/* Matched + Missing Skills with Evidence */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Matched */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--success-soft)] text-[var(--success)]">
                  <Check size={17} />
                </div>
                <div>
                  <h3 className="font-semibold">Matched Skills</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Skills found in your resume
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {jobMatch.matchedSkillEvidence?.length > 0 ? (
                  jobMatch.matchedSkillEvidence.map((item, index) => (
                    <div
                      key={`${item.skill}-${index}`}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--success-soft)] text-xs font-semibold text-[var(--success)]">
                          ✓
                        </span>
                        <span className="text-sm font-medium">
                          {item.skill}
                        </span>
                      </div>
                      <p className="mt-2 pl-7 text-xs leading-5 text-[var(--text-secondary)]">
                        {item.evidence}
                      </p>
                    </div>
                  ))
                ) : jobMatch.matchedSkills?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {jobMatch.matchedSkills.map((skill, index) => (
                      <span
                        key={index}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No matching skills detected.
                  </p>
                )}
              </div>
            </div>

            {/* Missing */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--error-soft)] text-[var(--error)]">
                  <X size={17} />
                </div>
                <div>
                  <h3 className="font-semibold">Missing Skills</h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Skills not explicitly demonstrated
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {jobMatch.missingSkillEvidence?.length > 0 ? (
                  jobMatch.missingSkillEvidence.map((item, index) => (
                    <div
                      key={`${item.skill}-${index}`}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--error-soft)] text-xs font-semibold text-[var(--error)]">
                          ×
                        </span>
                        <span className="text-sm font-medium">
                          {item.skill}
                        </span>
                      </div>
                      <p className="mt-2 pl-7 text-xs leading-5 text-[var(--text-secondary)]">
                        {item.evidence}
                      </p>
                    </div>
                  ))
                ) : jobMatch.missingSkills?.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {jobMatch.missingSkills.map((skill, index) => (
                      <span
                        key={index}
                        className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-muted)]">
                    No missing skills detected.
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Technical + Soft Gaps */}
          <div className="grid gap-6 md:grid-cols-2">
            <SkillGapCard
              title="Technical Gaps"
              subtitle="Technical requirements not explicitly found"
              items={jobMatch.missingTechnicalSkills}
              emptyText="No major technical gaps detected."
            />
            <SkillGapCard
              title="Soft Skill Gaps"
              subtitle="Soft skills not clearly demonstrated"
              items={jobMatch.missingSoftSkills}
              emptyText="No major soft-skill gaps detected."
            />
          </div>

          {/* Preferred Skills */}
          {jobMatch.preferredSkills?.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <h3 className="font-semibold">Preferred Skills</h3>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Additional skills requested by the employer
              </p>

              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {jobMatch.preferredSkills.map((skill, index) => {
                  const isMatched =
                    jobMatch.matchedPreferredSkills?.includes(skill);

                  return (
                    <div
                      key={index}
                      className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3"
                    >
                      <span className="text-sm">{skill}</span>
                      <span
                        className={`text-xs font-medium ${
                          isMatched
                            ? "text-[var(--success)]"
                            : "text-[var(--text-muted)]"
                        }`}
                      >
                        {isMatched ? "Matched" : "Missing"}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Keyword Gaps */}
          <SkillGapCard
            title="Keyword Gaps"
            subtitle="Important job-description concepts not clearly represented in your resume."
            items={jobMatch.keywordGaps}
            emptyText="No significant keyword gaps detected."
          />

          {/* Recommendations */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                <Lightbulb size={17} />
              </div>
              <div>
                <h3 className="font-semibold">Recommendations</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Practical ways to improve your match
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              {jobMatch.recommendations?.length > 0 ? (
                jobMatch.recommendations.map((recommendation, index) => (
                  <div
                    key={index}
                    className="flex gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-xs font-medium">
                      {index + 1}
                    </div>
                    <p className="text-sm leading-6 text-[var(--text-secondary)]">
                      {recommendation}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-[var(--text-muted)]">
                  No recommendations available.
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {showSaveModal && (
        <SaveApplicationModal onClose={() => setShowSaveModal(false)} />
      )}
    </div>
  );
}

function BreakdownCard({ title, subtitle, data }) {
  if (!data) return null;

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="mt-1 text-xs text-[var(--text-muted)]">{subtitle}</p>
        </div>
        <span className="text-xl font-semibold">{data.percentage}%</span>
      </div>

      <div className="mt-5 h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-all duration-700"
          style={{ width: `${data.percentage}%` }}
        />
      </div>

      <div className="mt-3 flex justify-between text-xs text-[var(--text-muted)]">
        <span>
          {data.matched} of {data.total} matched
        </span>
        <span>+{data.contribution} pts</span>
      </div>
    </div>
  );
}

function SkillGapCard({ title, subtitle, items, emptyText }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{subtitle}</p>

      <div className="mt-5 flex flex-wrap gap-2">
        {items?.length > 0 ? (
          items.map((item, index) => (
            <span
              key={index}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--text-secondary)]"
            >
              {item}
            </span>
          ))
        ) : (
          <p className="text-sm text-[var(--text-muted)]">{emptyText}</p>
        )}
      </div>
    </div>
  );
}

export default JobMatcher;
