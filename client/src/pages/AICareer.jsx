import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import api from "../services/api";

function AICareer() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);

  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [aiLoading, setAiLoading] = useState(false);

  const handleAskAI = async () => {
    if (!question.trim() || aiLoading) return;

    const currentQuestion = question.trim();

    const userMessage = {
      role: "user",
      content: currentQuestion,
    };

    setMessages((prev) => [...prev, userMessage]);
    setQuestion("");
    setAiLoading(true);

    try {
      const response = await api.post("/api/ai/career", {
        question: currentQuestion,
      });

      const aiMessage = {
        role: "assistant",
        content: response.data.answer,
      };

      setMessages((prev) => [...prev, aiMessage]);
    } catch (error) {
      console.error("AI request failed:", error);

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Sorry, I couldn't process your request right now.",
        },
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    const fetchApplications = async () => {
      try {
        const response = await api.get("/api/applications");
        if (active) {
          setApplications(response.data.applications || []);
        }
      } catch (error) {
        console.error("Failed to fetch applications:", error);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchApplications();

    return () => {
      active = false;
    };
  }, []);

  const totalApplications = applications.length;

  const interviews = applications.filter(
    (application) => application.status?.toLowerCase() === "interview"
  ).length;

  const offers = applications.filter(
    (application) => application.status?.toLowerCase() === "offer"
  ).length;

  const rejected = applications.filter(
    (application) => application.status?.toLowerCase() === "rejected"
  ).length;

  const interviewRate =
    totalApplications > 0
      ? Math.round((interviews / totalApplications) * 100)
      : 0;

  const offerRate =
    totalApplications > 0 ? Math.round((offers / totalApplications) * 100) : 0;

  const mostAppliedRole = getMostAppliedRole(applications);

  return (
    <div className="space-y-8">
      {/* Page Title */}
      <div>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Sparkles size={19} />
          </div>

          <div>
            <p className="text-xs text-[var(--text-muted)]">
              Career intelligence
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">
              AI Career Assistant
            </h1>
          </div>
        </div>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Understand your job search performance and discover where you can
          improve.
        </p>
      </div>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Applications"
          value={loading ? "..." : totalApplications}
          description="Total applications"
          icon={BriefcaseBusiness}
        />

        <StatCard
          title="Interviews"
          value={loading ? "..." : interviews}
          description={`${interviewRate}% interview rate`}
          icon={CalendarDays}
        />

        <StatCard
          title="Offers"
          value={loading ? "..." : offers}
          description={`${offerRate}% offer rate`}
          icon={Target}
        />

        <StatCard
          title="Rejected"
          value={loading ? "..." : rejected}
          description="Applications rejected"
          icon={TrendingUp}
        />
      </section>

      {/* Insights */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--surface-subtle)]">
              <Target size={17} />
            </div>

            <div>
              <h2 className="font-semibold">Job Search Insights</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Based on your application history
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <Insight
              label="Most applied role"
              value={mostAppliedRole || "Not enough data"}
            />
            <Insight label="Interview rate" value={`${interviewRate}%`} />
            <Insight label="Offer rate" value={`${offerRate}%`} />
            <Insight label="Total applications" value={totalApplications} />
          </div>
        </div>

        {/* AI Recommendations */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
              <Sparkles size={17} />
            </div>

            <div>
              <h2 className="font-semibold">AI Recommendations</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Suggestions based on your activity
              </p>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {getRecommendations({
              totalApplications,
              interviews,
              offers,
            }).map((recommendation, index) => (
              <div
                key={index}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
              >
                <div className="flex gap-3">
                  <div className="mt-0.5 text-[var(--text-muted)]">
                    <ArrowUpRight size={17} />
                  </div>

                  <div>
                    <p className="text-sm font-medium">{recommendation.title}</p>
                    <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                      {recommendation.text}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI Career Assistant Chat */}
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-6 py-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Sparkles size={18} />
          </div>

          <div>
            <h2 className="font-semibold">AI Career Assistant</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Get personalized advice based on your job search.
            </p>
          </div>
        </div>

        <div className="min-h-[320px] p-6">
          <div className="max-w-2xl space-y-4">
            {messages.length === 0 && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                  <Sparkles size={15} />
                </div>

                <div className="rounded-2xl rounded-tl-sm border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
                  <p className="text-sm leading-6 text-[var(--text-secondary)]">
                    Hi! I&apos;m your AI Career Assistant. Ask me anything about
                    your job search.
                  </p>
                </div>
              </div>
            )}

            {messages.map((message, index) => (
              <div
                key={index}
                className={`flex gap-3 ${
                  message.role === "user" ? "justify-end" : "justify-start"
                }`}
              >
                {message.role === "assistant" && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                    <Sparkles size={15} />
                  </div>
                )}

                <div
                  className={`max-w-xl rounded-2xl px-4 py-3 ${
                    message.role === "user"
                      ? "rounded-tr-sm bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                      : "rounded-tl-sm border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                  }`}
                >
                  <p className="text-sm leading-6">{message.content}</p>
                </div>
              </div>
            ))}

            {aiLoading && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)]">
                  <Sparkles size={15} />
                </div>

                <div className="rounded-2xl rounded-tl-sm border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3">
                  <p className="text-sm text-[var(--text-muted)]">
                    Thinking...
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="border-t border-[var(--border)] p-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleAskAI();
                }
              }}
              placeholder="Ask about your job search..."
              className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
            />

            <button
              type="button"
              onClick={handleAskAI}
              disabled={aiLoading || !question.trim()}
              className="rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {aiLoading ? "Thinking..." : "Ask AI"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function StatCard({ title, value, description, icon: Icon }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition hover:border-[var(--border-strong)]">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-subtle)]">
        <Icon size={19} className="text-[var(--text-secondary)]" />
      </div>

      <p className="mt-5 text-sm text-[var(--text-muted)]">{title}</p>
      <p className="mt-1 text-2xl font-semibold text-[var(--text-primary)]">
        {value}
      </p>
      <p className="mt-1 text-xs text-[var(--text-muted)]">{description}</p>
    </div>
  );
}

function Insight({ label, value }) {
  return (
    <div className="flex items-center justify-between border-b border-[var(--border)] pb-4 last:border-0">
      <span className="text-sm text-[var(--text-secondary)]">{label}</span>
      <span className="text-sm font-medium text-[var(--text-primary)]">
        {value}
      </span>
    </div>
  );
}

function getMostAppliedRole(applications) {
  if (!applications.length) return null;

  const counts = {};

  applications.forEach((application) => {
    const role = application.role?.trim();
    if (role) {
      counts[role] = (counts[role] || 0) + 1;
    }
  });

  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
}

function getRecommendations({ totalApplications, interviews, offers }) {
  const recommendations = [];

  if (totalApplications === 0) {
    recommendations.push({
      title: "Start tracking your applications",
      text: "Add your first job application so the system can analyze your job search.",
    });
  }

  if (totalApplications > 0 && interviews === 0) {
    recommendations.push({
      title: "Improve your application strategy",
      text: "You haven't reached the interview stage yet. Review your resume and tailor it to each job description.",
    });
  }

  if (totalApplications >= 5 && interviews > 0) {
    recommendations.push({
      title: "Prepare for interviews",
      text: "You're reaching the interview stage. Focus on technical and behavioral interview preparation.",
    });
  }

  if (interviews > 0 && offers === 0) {
    recommendations.push({
      title: "Focus on interview conversion",
      text: "You are getting interviews but no offers yet. Practice explaining projects, problem solving, and behavioral questions.",
    });
  }

  if (offers > 0) {
    recommendations.push({
      title: "Keep your momentum",
      text: "You've received an offer. Continue tracking your applications and comparing opportunities.",
    });
  }

  return recommendations.slice(0, 3);
}

export default AICareer;
