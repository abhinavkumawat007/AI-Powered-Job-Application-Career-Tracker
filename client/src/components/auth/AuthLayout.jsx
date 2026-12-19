import { Link } from "react-router-dom";
import { ShieldCheck, Sparkles, CheckCircle2 } from "lucide-react";
import ThemeSwitcher from "../ThemeSwitcher";

const HIGHLIGHTS = [
  "Deterministic ATS Parse Readiness, Resume Quality, and Job Match scoring",
  "Single-column text-selectable PDF resume builder & editor",
  "Private user-isolated job application tracking and AI guidance",
];

function AuthLayout({
  title,
  subtitle,
  badge = "CareerAI Account",
  children,
  footer,
}) {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text-primary)] flex flex-col">
      <header className="w-full border-b border-[var(--border)] bg-[var(--surface)]/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] rounded-md"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cta-bg)] text-xs font-bold text-[var(--cta-fg)]">
              C
            </span>
            <span>CareerAI</span>
          </Link>

          <ThemeSwitcher compact />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1fr_minmax(0,440px)] lg:gap-12">
          {/* Desktop Context Panel */}
          <aside className="hidden lg:block space-y-6 pr-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-sm)]">
              <ShieldCheck size={14} className="text-[var(--accent)]" />
              <span>Verified Workspace Security</span>
            </div>

            <div className="space-y-3">
              <h2 className="text-3xl font-semibold tracking-tight leading-tight">
                Build ATS-ready resumes and track every application in one place.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Keep your resumes, job match diagnostics, and application pipeline protected in your personal workspace.
              </p>
            </div>

            <ul className="space-y-3 pt-1">
              {HIGHLIGHTS.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 text-sm text-[var(--text-secondary)]"
                >
                  <CheckCircle2
                    size={16}
                    className="mt-0.5 shrink-0 text-[var(--accent)]"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </aside>

          {/* Focused Auth Card */}
          <section
            aria-label={title}
            className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-md)] sm:p-8"
          >
            <div className="mb-6">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
                <Sparkles size={12} className="text-[var(--accent)]" aria-hidden="true" />
                <span>{badge}</span>
              </div>

              <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                {title}
              </h1>

              {subtitle && (
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  {subtitle}
                </p>
              )}
            </div>

            {children}

            {footer && (
              <div className="mt-6 border-t border-[var(--border)] pt-5 text-center text-sm text-[var(--text-secondary)]">
                {footer}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default AuthLayout;
