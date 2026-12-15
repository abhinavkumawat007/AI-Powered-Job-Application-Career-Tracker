import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Lightbulb,
  Sparkles,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import api, { getStoredUser } from "../services/api";
import { useResumeSession } from "../context/ResumeContext";
import ResumeUploadCard from "../components/resume/ResumeUploadCard";

const BREAKDOWN_LABELS = [
  { key: "contactInformation", label: "Contact Information", max: 10 },
  { key: "resumeSections", label: "Resume Sections", max: 15 },
  { key: "technicalSkills", label: "Technical Skills", max: 20 },
  { key: "projects", label: "Projects", max: 15 },
  { key: "experience", label: "Experience", max: 15 },
  { key: "education", label: "Education", max: 10 },
  { key: "atsFormatting", label: "ATS Formatting", max: 15 },
];

function ResumeAnalyzer() {
  const navigate = useNavigate();
  const {
    activeResumeFile,
    selectResumeFile,
    lastAnalysis,
    setLastAnalysis,
  } = useResumeSession();

  const [file, setFile] = useState(activeResumeFile);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(lastAnalysis);
  const [error, setError] = useState("");

  // AI Resume Improvement state
  const [improveText, setImproveText] = useState("");
  const [improving, setImproving] = useState(false);
  const [improvement, setImprovement] = useState(null);
  const [improveError, setImproveError] = useState("");

  const handleSelectFile = (selectedFile) => {
    setFile(selectedFile);
    selectResumeFile(selectedFile);
    setAnalysis(null);
    setError("");
  };

  const handleAnalyze = async () => {
    if (!file) {
      setError("Please upload your resume first.");
      return;
    }

    try {
      setAnalyzing(true);
      setError("");
      setAnalysis(null);

      const formData = new FormData();
      formData.append("resume", file);

      const response = await api.post("/api/resume/analyze", formData);
      const result = response.data.analysis;

      setAnalysis(result);
      setLastAnalysis(result);

      const storedUser = getStoredUser() || {};
      const resumeScoreKey = storedUser.id
        ? `resumeScore_${storedUser.id}`
        : "resumeScore";

      localStorage.setItem(resumeScoreKey, String(result?.atsScore || 0));
    } catch (err) {
      setError(err.response?.data?.message || "Failed to analyze resume.");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleImproveResume = async () => {
    if (!improveText.trim()) {
      setImproveError("Enter a resume section or bullet point first.");
      return;
    }

    try {
      setImproving(true);
      setImproveError("");
      setImprovement(null);

      const response = await api.post("/api/resume-improve/improve", {
        resumeText: analysis?.summary || improveText.trim(),
        section: improveText,
      });

      setImprovement(response.data.result);
    } catch (err) {
      setImproveError(
        err.response?.data?.message || "Failed to improve resume."
      );
    } finally {
      setImproving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <FileCheck2 size={19} />
            </div>
            <div>
              <p className="text-xs text-[var(--text-muted)]">Resume Studio</p>
              <h1 className="text-2xl font-semibold tracking-tight">
                Resume Analyzer
              </h1>
            </div>
          </div>

          <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
            Upload your PDF resume to evaluate general ATS readiness, review
            strengths and weaknesses, and get actionable improvement guidance.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/job-matcher")}
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
        >
          Compare against a job
          <ArrowRight size={14} />
        </button>
      </div>

      {/* Upload Section */}
      <ResumeUploadCard
        file={file}
        sessionFile={activeResumeFile}
        onFileSelect={handleSelectFile}
        title="Upload your resume for ATS review"
        description="Analyze structure, formatting, contact completeness, and detected technical skills."
        error={error}
        onValidationError={setError}
      >
        {file && (
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={analyzing}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles size={17} />
            {analyzing ? "Analyzing..." : "Analyze Resume"}
          </button>
        )}
      </ResumeUploadCard>

      {/* Analysis Results */}
      {analysis && (
        <section className="space-y-6">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                  <Sparkles size={18} />
                </div>
                <div>
                  <h2 className="font-semibold">ATS Readiness Assessment</h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    Deterministic ATS scoring + AI feedback
                  </p>
                </div>
              </div>

              {analysis.provider && (
                <span className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs text-[var(--text-secondary)]">
                  AI: {analysis.provider}
                </span>
              )}
            </div>

            <div className="mt-6 grid gap-5 lg:grid-cols-[220px_1fr]">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6">
                <p className="text-sm text-[var(--text-muted)]">ATS Score</p>
                <div className="mt-2 flex items-baseline">
                  <span className="text-5xl font-semibold">
                    {analysis.atsScore ?? 0}
                  </span>
                  <span className="ml-1 text-lg text-[var(--text-muted)]">
                    /100
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-6">
                <p className="text-sm font-medium">Summary</p>
                <p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">
                  {analysis.summary || "No summary generated."}
                </p>
              </div>
            </div>

            {analysis.atsBreakdown && (
              <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {BREAKDOWN_LABELS.map(({ key, label, max }) => {
                  const score = analysis.atsBreakdown[key] ?? 0;
                  const pct = Math.min(100, Math.round((score / max) * 100));

                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">
                          {label}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)]">
                          {score}/{max}
                        </span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Strengths + Weaknesses */}
          {(analysis.strengths?.length > 0 ||
            analysis.weaknesses?.length > 0) && (
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--success-soft)] text-[var(--success)]">
                    <CheckCircle2 size={17} />
                  </div>
                  <h3 className="font-semibold">Strengths</h3>
                </div>

                <div className="mt-5 space-y-3">
                  {analysis.strengths?.map((item, index) => (
                    <div key={index} className="flex gap-3">
                      <span className="mt-1 text-xs text-[var(--success)]">
                        ✓
                      </span>
                      <p className="text-sm leading-6 text-[var(--text-secondary)]">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--warning-soft)] text-[var(--warning)]">
                    <X size={17} />
                  </div>
                  <h3 className="font-semibold">Areas to Improve</h3>
                </div>

                <div className="mt-5 space-y-3">
                  {analysis.weaknesses?.map((item, index) => (
                    <div key={index} className="flex gap-3">
                      <span className="mt-1 text-xs text-[var(--text-muted)]">
                        ×
                      </span>
                      <p className="text-sm leading-6 text-[var(--text-secondary)]">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Detected Skills */}
          {analysis.skills?.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <h3 className="font-semibold">Detected Skills</h3>
              <div className="mt-4 flex flex-wrap gap-2">
                {analysis.skills.map((skill, index) => (
                  <span
                    key={index}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1.5 text-sm text-[var(--text-secondary)]"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Recommendations / Suggestions */}
          {analysis.suggestions?.length > 0 && (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
                  <Lightbulb size={17} />
                </div>
                <div>
                  <h3 className="font-semibold">
                    Resume Improvement Recommendations
                  </h3>
                  <p className="text-xs text-[var(--text-muted)]">
                    Actionable steps to strengthen ATS readiness
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-3">
                {analysis.suggestions.map((suggestion, index) => (
                  <div
                    key={index}
                    className="flex gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface)] text-xs font-semibold text-[var(--text-primary)]">
                      {index + 1}
                    </div>
                    <p className="text-sm leading-6 text-[var(--text-secondary)]">
                      {suggestion}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* AI Resume Content Improvement */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Sparkles size={18} />
          </div>
          <div>
            <h2 className="font-semibold">AI Resume Content Improvement</h2>
            <p className="text-xs text-[var(--text-muted)]">
              Rewrite a resume bullet or section for stronger ATS clarity.
            </p>
          </div>
        </div>

        <div className="mt-5">
          <label className="text-sm font-medium">Resume Content</label>
          <textarea
            value={improveText}
            onChange={(event) => setImproveText(event.target.value)}
            placeholder="Paste a resume bullet, project description, or experience section..."
            className="mt-2 min-h-32 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
          />
        </div>

        {improveError && (
          <p className="mt-3 text-sm text-[var(--error)]">{improveError}</p>
        )}

        <button
          type="button"
          onClick={handleImproveResume}
          disabled={improving}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Sparkles size={17} />
          {improving ? "Improving Resume..." : "Improve With AI"}
        </button>

        {improvement && (
          <div className="mt-6 space-y-6 border-t border-[var(--border)] pt-6">
            <div className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                <h3 className="font-semibold">Original</h3>
                <p className="mt-3 text-sm leading-7 text-[var(--text-muted)]">
                  {improvement.original}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
                <h3 className="font-semibold">AI Improved</h3>
                <p className="mt-3 text-sm leading-7 text-[var(--text-primary)]">
                  {improvement.improved}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-subtle)] p-5">
              <div className="flex items-center gap-2">
                <Lightbulb size={18} className="text-[var(--accent)]" />
                <h3 className="font-semibold">What Changed</h3>
              </div>

              <div className="mt-4 space-y-3">
                {improvement.changes?.length > 0 ? (
                  improvement.changes.map((change, index) => (
                    <div key={index} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--surface)] text-xs font-medium">
                        {index + 1}
                      </span>
                      <p className="text-sm leading-6 text-[var(--text-secondary)]">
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
