import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  CircleDashed,
  Code2,
  Database,
  Hammer,
  Layers3,
  Radar,
  Server,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  SceneHeader,
  StoryFooterBanner,
  StoryHero,
  StoryReveal,
} from "../components/comingSoon/StoryShell";

const ROLE_PREVIEWS = [
  {
    id: "backend",
    title: "Backend Developer",
    icon: Server,
    tagline: "APIs, databases, scalability & reliability",
    summary: "Illustrative target profile for server-side engineering roles.",
    demonstrated: ["Node.js", "REST APIs", "JavaScript", "SQL Basics"],
    toDevelop: ["Docker", "Redis Caching", "System Design", "Testing"],
    requirements: [
      { label: "API & Server Architecture", current: 82, target: 90 },
      { label: "Database Modeling & Indexing", current: 64, target: 85 },
      { label: "Deployment & Containers", current: 35, target: 75 },
      { label: "Automated Testing", current: 48, target: 80 },
    ],
    roadmap: [
      { phase: "Discover gaps", detail: "Compare resume evidence with backend role expectations." },
      { phase: "Learn skills", detail: "Focus on containerization, caching, and query tuning." },
      { phase: "Build projects", detail: "Ship a rate-limited API with Redis and integration tests." },
      { phase: "Grow confidence", detail: "Re-evaluate readiness with stronger proof of work." },
    ],
  },
  {
    id: "fullstack",
    title: "Full Stack Developer",
    icon: Layers3,
    tagline: "End-to-end web products, UI to cloud",
    summary: "Illustrative target profile for product-focused full stack roles.",
    demonstrated: ["React.js", "Tailwind CSS", "Node.js", "MongoDB"],
    toDevelop: ["TypeScript", "CI/CD Pipelines", "Playwright", "Cloud Deploy"],
    requirements: [
      { label: "Frontend Architecture", current: 85, target: 90 },
      { label: "Backend Integration", current: 74, target: 85 },
      { label: "Type Safety & Testing", current: 42, target: 80 },
      { label: "Delivery & DevOps", current: 38, target: 75 },
    ],
    roadmap: [
      { phase: "Discover gaps", detail: "Spot which frontend or deployment skills need deeper proof." },
      { phase: "Learn skills", detail: "Add TypeScript patterns and end-to-end testing fundamentals." },
      { phase: "Build projects", detail: "Migrate a key feature to TypeScript with automated checks." },
      { phase: "Grow confidence", detail: "Present cohesive full-stack ownership in applications." },
    ],
  },
  {
    id: "data",
    title: "Data Analyst",
    icon: Database,
    tagline: "SQL, insights, storytelling & dashboards",
    summary: "Illustrative target profile for analytics & BI roles.",
    demonstrated: ["Python", "SQL", "Spreadsheets", "Data Cleaning"],
    toDevelop: ["Power BI / Tableau", "A/B Testing", "Statistics", "dbt Basics"],
    requirements: [
      { label: "SQL & Data Wrangling", current: 78, target: 90 },
      { label: "Visualization & Reporting", current: 56, target: 85 },
      { label: "Statistical Reasoning", current: 44, target: 80 },
      { label: "Experimentation", current: 30, target: 70 },
    ],
    roadmap: [
      { phase: "Discover gaps", detail: "Highlight technical analysis areas versus business storytelling." },
      { phase: "Learn skills", detail: "Practice cohort analysis, BI dashboards, and hypothesis tests." },
      { phase: "Build projects", detail: "Publish an interactive dashboard backed by a real SQL case study." },
      { phase: "Grow confidence", detail: "Communicate insights clearly for product and hiring teams." },
    ],
  },
];

const ROADMAP_ICONS = [Radar, BookOpen, Hammer, TrendingUp];

function SkillGapHeroGraphic() {
  return (
    <div className="cs-float relative w-full max-w-[300px] rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-5 shadow-[var(--shadow-md)]">
      <div className="flex items-center justify-between text-xs font-medium text-[var(--text-muted)]">
        <span>Illustrative Snapshot</span>
        <Code2 size={14} className="text-[var(--accent)]" />
      </div>
      <svg viewBox="0 0 260 150" className="mt-3 h-auto w-full" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="sgLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--success)" />
            <stop offset="100%" stopColor="var(--accent)" />
          </linearGradient>
        </defs>
        <path
          d="M 28 112 C 80 112, 86 58, 132 58 C 178 58, 186 28, 232 28"
          fill="none"
          stroke="url(#sgLineGrad)"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M 28 112 C 80 112, 86 58, 132 58 C 178 58, 186 28, 232 28"
          fill="none"
          stroke="var(--border)"
          strokeWidth="1"
          strokeDasharray="4 5"
          transform="translate(0, 18)"
        />
        <circle cx="28" cy="112" r="7" fill="var(--success)" />
        <circle cx="132" cy="58" r="8" fill="var(--warning)" />
        <circle cx="232" cy="28" r="8" fill="var(--accent)" className="cs-pulse-soft" />
        <text x="12" y="136" fill="var(--text-muted)" fontSize="10" fontWeight="500">Current</text>
        <text x="108" y="82" fill="var(--text-muted)" fontSize="10" fontWeight="500">Focus</text>
        <text x="196" y="50" fill="var(--text-primary)" fontSize="10" fontWeight="600">Target Role</text>
      </svg>
    </div>
  );
}

function SkillGapPreview() {
  const [selectedRoleId, setSelectedRoleId] = useState("backend");
  const activeRole =
    ROLE_PREVIEWS.find((role) => role.id === selectedRoleId) || ROLE_PREVIEWS[0];

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <StoryHero
        sectionLabel="Career Intelligence · Intelligent Skill Gap Analysis"
        headline="Know what you're missing. Learn what matters."
        supportingText="Your next opportunity begins with understanding your skills. We're building a smarter way to discover what to learn and how to move forward."
        previewLabel="Illustrative Preview — No Real Analysis"
        secondaryAction="resume-builder"
        accentGraphic={<SkillGapHeroGraphic />}
      />

      {/* Scene 1 — Choose Your Direction */}
      <StoryReveal>
        <section className="space-y-5" aria-labelledby="scene-direction-heading">
          <SceneHeader
            step="Scene 1"
            title="Choose Your Direction"
            description="Select a sample career direction below to preview how CareerAI will tailor your future skill map."
          />

          <div
            role="radiogroup"
            aria-label="Illustrative target career role"
            className="grid gap-4 md:grid-cols-3"
          >
            {ROLE_PREVIEWS.map((role) => {
              const Icon = role.icon;
              const isActive = role.id === activeRole.id;

              return (
                <button
                  key={role.id}
                  type="button"
                  role="radio"
                  aria-checked={isActive}
                  onClick={() => setSelectedRoleId(role.id)}
                  className={`group rounded-2xl border p-5 text-left transition-all ${
                    isActive
                      ? "border-[var(--accent)] bg-[var(--surface)] shadow-[var(--shadow-md)] ring-1 ring-[var(--accent)]/30"
                      : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl transition ${
                        isActive
                          ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                          : "bg-[var(--surface-subtle)] text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon size={20} aria-hidden="true" />
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        isActive
                          ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                          : "bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                      }`}
                    >
                      {isActive ? "Selected" : "Preview"}
                    </span>
                  </div>

                  <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                    {role.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    {role.tagline}
                  </p>
                </button>
              );
            })}
          </div>
        </section>
      </StoryReveal>

      {/* Scene 2 — Discover Your Skill Gaps */}
      <StoryReveal delayMs={60}>
        <section className="space-y-5" aria-labelledby="scene-gaps-heading">
          <SceneHeader
            step="Scene 2"
            title="Discover Your Skill Gaps"
            description={`Conceptual comparison for ${activeRole.title}. Example bars and chips are fictional previews only.`}
          />

          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            {/* Skill Node Overview */}
            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="space-y-5">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--success)] uppercase">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Demonstrated Skills (Example)
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {activeRole.demonstrated.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-1 text-xs font-medium text-[var(--success)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="border-t border-[var(--border)] pt-5">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--warning)] uppercase">
                    <CircleDashed size={14} aria-hidden="true" />
                    Skills to Develop (Example)
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {activeRole.toDevelop.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-1 text-xs font-medium text-[var(--warning)]"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
                <svg viewBox="0 0 360 72" className="h-auto w-full" aria-hidden="true">
                  <line x1="48" y1="36" x2="180" y2="36" stroke="var(--success)" strokeWidth="2.5" strokeDasharray="5 4" />
                  <line x1="180" y1="36" x2="312" y2="36" stroke="var(--accent)" strokeWidth="2.5" strokeDasharray="5 4" />
                  <circle cx="48" cy="36" r="14" fill="var(--surface)" stroke="var(--success)" strokeWidth="2.5" />
                  <circle cx="180" cy="36" r="14" fill="var(--surface)" stroke="var(--warning)" strokeWidth="2.5" />
                  <circle cx="312" cy="36" r="14" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="2.5" />
                  <text x="48" y="66" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontWeight="500">Your Base</text>
                  <text x="180" y="66" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontWeight="500">Gap Focus</text>
                  <text x="312" y="66" textAnchor="middle" fill="var(--text-primary)" fontSize="10" fontWeight="600">Role Target</text>
                </svg>
              </div>
            </div>

            {/* Conceptual Target Bars */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Target Role Requirements (Illustrative)
                </h3>
                <Sparkles size={15} className="text-[var(--accent)]" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {activeRole.summary}
              </p>

              <div className="mt-6 space-y-5">
                {activeRole.requirements.map((item) => (
                  <div key={item.label} className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      <span className="text-[var(--text-muted)]">
                        Sample gap marker
                      </span>
                    </div>

                    <div
                      className="relative h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-subtle)]"
                      aria-hidden="true"
                    >
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-primary)] transition-all duration-500"
                        style={{ width: `${item.current}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-[var(--accent)] transition-all duration-500"
                        style={{ left: `${item.target}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-[var(--border)] pt-4 text-[11px] text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[var(--text-primary)]" />
                  Illustrative current level
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-0.5 bg-[var(--accent)]" />
                  Illustrative target marker
                </span>
              </div>
            </div>
          </div>
        </section>
      </StoryReveal>

      {/* Scene 3 — Your Future Learning Roadmap */}
      <StoryReveal delayMs={100}>
        <section className="space-y-5" aria-labelledby="scene-roadmap-heading">
          <SceneHeader
            step="Scene 3"
            title="Your Future Learning Roadmap"
            description="A guided step-by-step progression designed to turn identified skill gaps into demonstrable project proof."
          />

          <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-[54px] right-12 left-12 hidden h-px bg-[var(--border-strong)] lg:block"
            />
            <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {activeRole.roadmap.map((node, index) => {
                const Icon = ROADMAP_ICONS[index] || ArrowRight;

                return (
                  <li
                    key={node.phase}
                    className="relative flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-5 transition hover:border-[var(--border-strong)]"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                        <Icon size={18} aria-hidden="true" />
                      </div>
                      <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                        0{index + 1}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {node.phase}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {node.detail}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>
      </StoryReveal>

      <StoryFooterBanner
        message="Your personalized learning journey is coming soon."
        secondaryAction="job-matcher"
      />
    </div>
  );
}

export default SkillGapPreview;
