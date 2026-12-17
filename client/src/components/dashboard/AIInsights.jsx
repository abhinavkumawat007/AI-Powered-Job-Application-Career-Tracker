import {
  Sparkles,
  ArrowRight,
  FileText,
  Target,
  MessageSquare,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

function AIInsights({ applications = [], resumeScore = 0, scoreDisplay = null }) {
  const navigate = useNavigate();

  const totalApplications = applications.length;

  const interviews = applications.filter(
    (application) => application.status?.toLowerCase() === "interview"
  ).length;

  const offers = applications.filter(
    (application) => application.status?.toLowerCase() === "offer"
  ).length;

  const insights = [];

  if (scoreDisplay?.mode === "v1") {
    const atsText =
      scoreDisplay.atsDisplay && scoreDisplay.atsDisplay !== "—"
        ? `Parse Readiness (Beta): ${scoreDisplay.atsDisplay}${scoreDisplay.atsRange ? "/100" : ""}`
        : "Parse Readiness (Beta): Unavailable";
    const qualText =
      scoreDisplay.qualityDisplay && scoreDisplay.qualityDisplay !== "—"
        ? `Resume Quality (Beta): ${scoreDisplay.qualityDisplay}${scoreDisplay.qualityRange ? "/100" : ""}`
        : "Resume Quality (Beta): Unavailable";
    insights.push({
      icon: FileText,
      title: "Independent Resume Assessments",
      text: `${atsText} · ${qualText}. Open Resume Analyzer for full evidence & coverage.${scoreDisplay.hasLegacyUnrangedV1 ? " (*Re-analyze to display score range.)" : ""}`,
      action: () => navigate("/resume-analyzer"),
    });
  } else if (scoreDisplay?.mode === "legacy" || resumeScore > 0) {
    const legScore = scoreDisplay?.legacyScore ?? resumeScore;
    insights.push({
      icon: FileText,
      title: "Legacy Resume Analysis",
      text: `Your legacy ATS readiness score is ${legScore}/100. Re-upload in Resume Analyzer for independent Parse Readiness (Beta) and Resume Quality (Beta) ranges.`,
      action: () => navigate("/resume-analyzer"),
    });
  } else {
    insights.push({
      icon: FileText,
      title: "Analyze your resume",
      text: "Upload your resume to get independent Parse Readiness (Beta) and Resume Quality (Beta) assessments.",
      action: () => navigate("/resume-analyzer"),
    });
  }

  if (totalApplications > 0) {
    insights.push({
      icon: Target,
      title: "Application activity",
      text: `You are currently tracking ${totalApplications} application${
        totalApplications === 1 ? "" : "s"
      }. Keep your application statuses updated.`,
      action: () => navigate("/applications"),
    });
  } else {
    insights.push({
      icon: Target,
      title: "Start tracking applications",
      text: "Add your first application to start monitoring your job search activity.",
      action: () => navigate("/applications"),
    });
  }

  if (interviews > 0) {
    insights.push({
      icon: MessageSquare,
      title: "Interview preparation",
      text: `You currently have ${interviews} interview${
        interviews === 1 ? "" : "s"
      } in your application pipeline. Use the AI Career section to prepare.`,
      action: () => navigate("/ai-career"),
    });
  } else if (offers > 0) {
    insights.push({
      icon: MessageSquare,
      title: "Offer progress",
      text: `You currently have ${offers} offer${
        offers === 1 ? "" : "s"
      } in your tracker. Keep your application records up to date.`,
      action: () => navigate("/applications"),
    });
  } else {
    insights.push({
      icon: MessageSquare,
      title: "Prepare for interviews",
      text: "Use the AI Career Assistant to practice interview questions and improve your preparation.",
      action: () => navigate("/ai-career"),
    });
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Sparkles size={17} />
          </div>

          <div>
            <h3 className="font-semibold text-[var(--text-primary)]">
              AI Career Insights
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Based on your current activity
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate("/ai-career")}
          className="text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
          aria-label="Open AI Career Assistant"
        >
          <ArrowRight size={17} />
        </button>
      </div>

      <div className="mt-6 space-y-3">
        {insights.map((insight, index) => {
          const Icon = insight.icon;

          return (
            <button
              key={`${insight.title}-${index}`}
              type="button"
              onClick={insight.action}
              className="group w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-left transition hover:bg-[var(--surface-hover)]"
            >
              <div className="flex gap-3">
                <div className="mt-0.5 text-[var(--text-muted)]">
                  <Icon size={17} />
                </div>

                <div>
                  <h4 className="text-sm font-medium text-[var(--text-primary)]">
                    {insight.title}
                  </h4>

                  <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                    {insight.text}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default AIInsights;
