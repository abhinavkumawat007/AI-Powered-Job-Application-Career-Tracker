import { useEffect, useState } from "react";
import {
  Bell,
  BriefcaseBusiness,
  CalendarDays,
  FileText,
  Target,
} from "lucide-react";

import api, { getStoredUser } from "../services/api";
import {
  readVersionedAssessmentSummary,
  getDashboardScoreDisplay,
} from "../lib/assessmentAdapters";
import ApplicationModal from "../components/dashboard/ApplicationModal";
import StatCard from "../components/dashboard/StatCard";
import ApplicationChart from "../components/dashboard/ApplicationChart";
import AIInsights from "../components/dashboard/AIInsights";
import RecentApplications from "../components/dashboard/RecentApplications";

function Dashboard() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showApplicationModal, setShowApplicationModal] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [dismissedNotificationKeys, setDismissedNotificationKeys] = useState(
    () => {
      try {
        return JSON.parse(
          localStorage.getItem("dismissedCareerNotifications") || "[]"
        );
      } catch {
        return [];
      }
    }
  );

  const user = getStoredUser() || { name: "there" };
  const firstName = user.name?.split(" ")[0] || "there";

  useEffect(() => {
    let active = true;

    const loadApplications = async () => {
      try {
        const response = await api.get("/api/applications");
        if (active) {
          setApplications(response.data.applications || []);
        }
      } catch (error) {
        console.error("Failed to fetch dashboard applications:", error);
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadApplications();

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

  const resumeScoreKey = user.id ? `resumeScore_${user.id}` : "resumeScore";
  const resumeScore = Number(localStorage.getItem(resumeScoreKey) || 0);
  const assessmentSummary = readVersionedAssessmentSummary(user.id);
  const scoreDisplay = getDashboardScoreDisplay({
    summary: assessmentSummary,
    legacyScore: resumeScore,
  });

  const notifications = [];
  const now = new Date();

  const addDays = (date, days) => {
    const result = new Date(date);
    result.setDate(result.getDate() + days);
    return result;
  };

  applications.forEach((application) => {
    if (application.interviewDate) {
      const interviewDate = new Date(application.interviewDate);
      if (interviewDate >= now && interviewDate <= addDays(now, 7)) {
        notifications.push({
          type: "interview",
          title: "Upcoming interview",
          text: `${application.company} · ${application.role}`,
          date: interviewDate,
        });
      }
    }

    if (application.deadline) {
      const deadline = new Date(application.deadline);
      if (deadline >= now && deadline <= addDays(now, 7)) {
        notifications.push({
          type: "deadline",
          title: "Application deadline approaching",
          text: `${application.company} · ${application.role}`,
          date: deadline,
        });
      }
    }

    if (application.status?.toLowerCase() === "offer") {
      notifications.push({
        type: "offer",
        title: "Offer received",
        text: `${application.company} · ${application.role}`,
        date: new Date(
          application.updatedAt ||
            application.createdAt ||
            application.appliedDate
        ),
      });
    }
  });

  notifications.sort((a, b) => new Date(a.date) - new Date(b.date));

  const getNotificationKey = (notification) => {
    return [
      notification.type,
      notification.title,
      notification.text,
      new Date(notification.date).getTime(),
    ].join("|");
  };

  const activeNotifications = notifications.filter(
    (notification) =>
      !dismissedNotificationKeys.includes(getNotificationKey(notification))
  );

  const handleNotificationToggle = () => {
    if (!showNotifications) {
      setShowNotifications(true);
      return;
    }

    const currentKeys = activeNotifications.map(getNotificationKey);
    const updatedKeys = [
      ...new Set([...dismissedNotificationKeys, ...currentKeys]),
    ];

    setDismissedNotificationKeys(updatedKeys);
    localStorage.setItem(
      "dismissedCareerNotifications",
      JSON.stringify(updatedKeys)
    );
    setShowNotifications(false);
  };

  return (
    <div className="space-y-8">
      {/* Greeting & Quick Actions */}
      <section>
        <div className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="text-sm text-[var(--text-muted)]">
              {new Date().toLocaleDateString("en-IN", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}
            </p>

            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Welcome back, {firstName}{" "}
              <span className="text-[var(--text-muted)]">👋</span>
            </h1>

            <p className="mt-2 max-w-xl text-sm leading-6 text-[var(--text-secondary)]">
              Here&apos;s an overview of your job search and what you can
              improve next.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={handleNotificationToggle}
                className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                aria-label="Notifications"
              >
                <Bell size={17} />

                {activeNotifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-semibold text-[var(--accent-foreground)]">
                    {activeNotifications.length > 9
                      ? "9+"
                      : activeNotifications.length}
                  </span>
                )}
              </button>

              {showNotifications && (
                <div className="fixed inset-x-3 top-20 z-40 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-lg)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-80">
                  <div className="border-b border-[var(--border)] px-4 py-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold">Notifications</h3>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          Important updates from your job search
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setShowNotifications(false)}
                        className="text-xs text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  <div className="max-h-96 overflow-y-auto">
                    {activeNotifications.length > 0 ? (
                      activeNotifications.map((notification, index) => (
                        <div
                          key={`${notification.title}-${index}`}
                          className="border-b border-[var(--border)] px-4 py-4 last:border-b-0 hover:bg-[var(--surface-hover)]"
                        >
                          <div className="flex gap-3">
                            <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" />

                            <div className="min-w-0">
                              <p className="text-sm font-medium text-[var(--text-primary)]">
                                {notification.title}
                              </p>

                              <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                                {notification.text}
                              </p>

                              <p className="mt-2 text-[10px] text-[var(--text-muted)]">
                                {new Date(notification.date).toLocaleDateString(
                                  "en-IN",
                                  {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  }
                                )}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="px-4 py-10 text-center">
                        <Bell
                          size={24}
                          className="mx-auto text-[var(--text-muted)]"
                        />
                        <p className="mt-3 text-sm text-[var(--text-secondary)]">
                          No notifications
                        </p>
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          You&apos;re all caught up.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowApplicationModal(true)}
              className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
            >
              <BriefcaseBusiness size={16} />
              Add application
            </button>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Offers"
          value={loading ? "..." : offers}
          description="Offer stage"
          trend={null}
          icon={Target}
        />

        <StatCard
          title="Applications"
          value={loading ? "..." : totalApplications}
          description="Total applications"
          trend={null}
          icon={BriefcaseBusiness}
        />

        <StatCard
          title="Interviews"
          value={loading ? "..." : interviews}
          description="Interview stage"
          trend={null}
          icon={CalendarDays}
        />

        <StatCard
          title={
            scoreDisplay.mode === "v1"
              ? "Resume Assessment"
              : scoreDisplay.mode === "legacy"
                ? "Legacy Readiness"
                : "Resume Score"
          }
          value={
            scoreDisplay.mode === "v1"
              ? `${scoreDisplay.atsDisplay} / ${scoreDisplay.qualityDisplay}`
              : scoreDisplay.legacyScore !== null
                ? `${scoreDisplay.legacyScore}%`
                : "—"
          }
          description={
            scoreDisplay.mode === "v1"
              ? `Parse Readiness (Beta) / Resume Quality${scoreDisplay.hasLegacyUnrangedV1 ? " (*re-analyze for range)" : ""}`
              : scoreDisplay.mode === "legacy"
                ? "Legacy readiness score (re-analyze for beta range)"
                : "Analyze resume to score"
          }
          trend={null}
          icon={FileText}
        />
      </section>

      {/* Main grid */}
      <section className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <ApplicationChart applications={applications} />
        <AIInsights
          applications={applications}
          resumeScore={resumeScore}
          scoreDisplay={scoreDisplay}
        />
      </section>

      {/* Applications */}
      <section>
        <RecentApplications applications={applications} />
      </section>

      {showApplicationModal && (
        <ApplicationModal
          onClose={() => setShowApplicationModal(false)}
          onApplicationAdded={(newApplication) => {
            setApplications((prev) => [newApplication, ...prev]);
          }}
        />
      )}
    </div>
  );
}

export default Dashboard;
