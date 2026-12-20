import { useState } from "react";
import {
  Award,
  BriefcaseBusiness,
  CalendarClock,
  FileText,
  Flag,
  MessageSquareText,
  Send,
  TrendingUp,
} from "lucide-react";
import {
  SceneHeader,
  StoryFooterBanner,
  StoryHero,
  StoryReveal,
} from "../components/comingSoon/StoryShell";

const SAMPLE_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
const SAMPLE_APPLICATIONS = [4, 7, 11, 9, 14, 18];
const SAMPLE_INTERVIEWS = [0, 1, 2, 2, 4, 5];

const MILESTONES = [
  {
    id: "resume",
    label: "First Resume",
    step: "Milestone 01",
    icon: FileText,
    caption: "Drafting a clean, single-column resume that represents your real strengths.",
    previewMeta: "Chapter 1 · Foundation",
  },
  {
    id: "application",
    label: "First Application",
    step: "Milestone 02",
    icon: Send,
    caption: "Turning preparation into action and building consistent application momentum.",
    previewMeta: "Chapter 2 · Momentum",
  },
  {
    id: "interview",
    label: "First Interview",
    step: "Milestone 03",
    icon: MessageSquareText,
    caption: "Seeing your efforts spark real conversations with hiring teams.",
    previewMeta: "Chapter 3 · Conversations",
  },
  {
    id: "offer",
    label: "First Offer",
    step: "Milestone 04",
    icon: Award,
    caption: "Celebrating the outcome of steady effort, learning, and thoughtful tracking.",
    previewMeta: "Chapter 4 · Breakthrough",
  },
];

function CareerHeroGraphic() {
  return (
    <div className="cs-float relative w-full max-w-[300px] rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-5 shadow-[var(--shadow-md)]">
      <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
        <span>Illustrative Trajectory</span>
        <Flag size={14} className="text-[var(--accent)]" />
      </div>
      <svg viewBox="0 0 260 140" className="mt-3 h-auto w-full" aria-hidden="true">
        <defs>
          <linearGradient id="cjArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M 16 112 L 62 96 L 108 78 L 154 84 L 200 48 L 244 26 L 244 124 L 16 124 Z"
          fill="url(#cjArea)"
        />
        <polyline
          points="16,112 62,96 108,78 154,84 200,48 244,26"
          fill="none"
          stroke="var(--accent)"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="112" r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" />
        <circle cx="108" cy="78" r="4.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2.5" />
        <circle cx="244" cy="26" r="6" fill="var(--accent)" className="cs-pulse-soft" />
      </svg>
      <p className="mt-1 text-[11px] text-[var(--text-muted)]">
        Fictional preview graphic · Not your data
      </p>
    </div>
  );
}

function CareerJourneyPreview() {
  const [activeMilestoneId, setActiveMilestoneId] = useState("resume");

  const maxApps = Math.max(...SAMPLE_APPLICATIONS);
  const chartW = 540;
  const chartH = 175;
  const padX = 36;
  const padTop = 18;
  const padBottom = 32;
  const usableW = chartW - padX * 2;
  const usableH = chartH - padTop - padBottom;

  const toPoint = (val, idx) => {
    const x = padX + (usableW / (SAMPLE_MONTHS.length - 1)) * idx;
    const y = padTop + usableH - (val / maxApps) * usableH;
    return [x, y];
  };

  const appPoints = SAMPLE_APPLICATIONS.map((v, i) => toPoint(v, i));
  const interviewPoints = SAMPLE_INTERVIEWS.map((v, i) => toPoint(v, i));

  const appLine = appPoints.map(([x, y]) => `${x},${y}`).join(" ");
  const interviewLine = interviewPoints.map(([x, y]) => `${x},${y}`).join(" ");
  const areaPath = `M ${appPoints[0][0]},${padTop + usableH} ${appPoints
    .map(([x, y]) => `L ${x},${y}`)
    .join(" ")} L ${appPoints[appPoints.length - 1][0]},${padTop + usableH} Z`;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <StoryHero
        sectionLabel="Career Intelligence · Career Journey & Analytics"
        headline="Every application tells a story. Soon, you'll see the bigger picture."
        supportingText="We're building a beautiful new way to visualize your career progress, understand your journey and celebrate every milestone."
        previewLabel="Fictional Preview Data — Coming Soon"
        secondaryAction="resume-builder"
        accentGraphic={<CareerHeroGraphic />}
      />

      {/* Scene 1 — Where It All Begins */}
      <StoryReveal>
        <section className="space-y-5">
          <SceneHeader
            step="Scene 1"
            title="Where It All Begins"
            description="A calm look at how each career chapter begins—from shaping your first resume to sending out your earliest applications."
          />

          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <FileText size={20} aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Crafting Your First Resume
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                Organize your projects, skills, and achievements into one clear story ready for hiring teams.
              </p>
              <div className="mt-5 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4" aria-hidden="true">
                <div className="h-2.5 w-2/5 rounded-full bg-[var(--text-primary)]/70" />
                <div className="h-2 w-4/5 rounded-full bg-[var(--text-muted)]/35" />
                <div className="h-2 w-3/5 rounded-full bg-[var(--text-muted)]/30" />
              </div>
            </div>

            <div className="hidden justify-center md:flex" aria-hidden="true">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--accent)] shadow-[var(--shadow-sm)]">
                <TrendingUp size={18} />
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--info-soft)] text-[var(--info)]">
                <BriefcaseBusiness size={20} aria-hidden="true" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Sending Your First Applications
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                Log every opportunity cleanly so future analytics can turn small weekly actions into clear progress trends.
              </p>
              <div className="mt-5 flex flex-wrap gap-2" aria-hidden="true">
                {["Applied", "Screening", "Interview", "Offer"].map((stage) => (
                  <span
                    key={stage}
                    className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                  >
                    {stage}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </StoryReveal>

      {/* Scene 2 — See Your Growth */}
      <StoryReveal delayMs={60}>
        <section className="space-y-5">
          <SceneHeader
            step="Scene 2"
            title="See Your Growth"
            description="Sample monthly momentum chart illustrating future trend insights. Every number shown below is fictional."
          />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,0.55fr)]">
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Application &amp; Interview Trends (Fictional Example)
                  </h3>
                  <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                    Simulated 6-month story preview — not connected to your account data
                  </p>
                </div>

                <div className="flex items-center gap-4 text-[11px] text-[var(--text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" />
                    Applications
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--info)]" />
                    Interviews
                  </span>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="h-auto w-full min-w-[320px]"
                  role="img"
                  aria-label="Fictional example line chart comparing monthly application and interview activity"
                >
                  <defs>
                    <linearGradient id="appAreaFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>

                  {[0.25, 0.5, 0.75, 1].map((fraction) => {
                    const y = padTop + usableH - usableH * fraction;
                    return (
                      <line
                        key={fraction}
                        x1={padX}
                        x2={chartW - padX}
                        y1={y}
                        y2={y}
                        stroke="var(--border)"
                        strokeDasharray="4 4"
                      />
                    );
                  })}

                  <path d={areaPath} fill="url(#appAreaFill)" />
                  <polyline
                    points={appLine}
                    fill="none"
                    stroke="var(--accent)"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <polyline
                    points={interviewLine}
                    fill="none"
                    stroke="var(--info)"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {appPoints.map(([x, y], idx) => (
                    <circle
                      key={`a-${SAMPLE_MONTHS[idx]}`}
                      cx={x}
                      cy={y}
                      r="4"
                      fill="var(--surface)"
                      stroke="var(--accent)"
                      strokeWidth="2.2"
                    />
                  ))}
                  {interviewPoints.map(([x, y], idx) => (
                    <circle
                      key={`i-${SAMPLE_MONTHS[idx]}`}
                      cx={x}
                      cy={y}
                      r="3.5"
                      fill="var(--surface)"
                      stroke="var(--info)"
                      strokeWidth="2.2"
                    />
                  ))}

                  {SAMPLE_MONTHS.map((month, idx) => {
                    const [x] = toPoint(0, idx);
                    return (
                      <text
                        key={month}
                        x={x}
                        y={chartH - 8}
                        textAnchor="middle"
                        fill="var(--chart-tick)"
                        fontSize="11"
                        fontWeight="500"
                      >
                        {month}
                      </text>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
              {[
                { label: "Application Activity", value: "63 sample", note: "Fictional 6-month total", icon: Send },
                { label: "Interview Progress", value: "14 sample", note: "Fictional stages logged", icon: MessageSquareText },
                { label: "Career Milestones", value: "4 chapters", note: "Illustrative journey arc", icon: CalendarClock },
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)]"
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span>{stat.label}</span>
                      <Icon size={15} className="text-[var(--accent)]" aria-hidden="true" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                      {stat.value}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">{stat.note}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </StoryReveal>

      {/* Scene 3 — Milestones That Matter */}
      <StoryReveal delayMs={100}>
        <section className="space-y-5">
          <SceneHeader
            step="Scene 3"
            title="Milestones That Matter"
            description="Every step forward deserves visibility. Select a sample milestone below to explore the future timeline."
          />

          <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[56px] right-12 left-12 hidden h-px bg-[var(--border-strong)] lg:block"
            />
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {MILESTONES.map((milestone, index) => {
                const Icon = milestone.icon;
                const isActive = activeMilestoneId === milestone.id;

                return (
                  <li key={milestone.id}>
                    <button
                      type="button"
                      onClick={() => setActiveMilestoneId(milestone.id)}
                      aria-pressed={isActive}
                      className={`relative flex h-full w-full flex-col gap-3 rounded-2xl border p-5 text-left transition ${
                        isActive
                          ? "border-[var(--accent)] bg-[var(--surface-elevated)] shadow-[var(--shadow-md)]"
                          : "border-[var(--border)] bg-[var(--surface-elevated)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div
                          className={`flex h-10 w-10 items-center justify-center rounded-xl transition ${
                            isActive
                              ? "bg-[var(--accent)] text-[var(--accent-foreground)] cs-pulse-soft"
                              : "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                          }`}
                        >
                          <Icon size={18} aria-hidden="true" />
                        </div>
                        <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                          0{index + 1}
                        </span>
                      </div>

                      <div>
                        <p className="text-[11px] font-medium text-[var(--accent)]">
                          {milestone.step}
                        </p>
                        <h3 className="mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
                          {milestone.label}
                        </h3>
                      </div>

                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {milestone.caption}
                      </p>

                      <span className="mt-auto pt-1 text-[11px] font-medium text-[var(--text-muted)]">
                        {milestone.previewMeta}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </StoryReveal>

      <StoryFooterBanner
        message="Your career story is still being written. Something exciting is coming soon."
        secondaryAction="resume-builder"
      />
    </div>
  );
}

export default CareerJourneyPreview;
