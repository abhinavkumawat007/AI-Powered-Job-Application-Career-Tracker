import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Clock, FilePenLine, GitCompareArrows, Info } from "lucide-react";

export function StoryReveal({ children, className = "", delayMs = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return true;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return true;
    return typeof IntersectionObserver === "undefined";
  });

  useEffect(() => {
    if (visible) return undefined;
    const node = ref.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -24px 0px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [visible]);

  return (
    <div
      ref={ref}
      style={delayMs ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`cs-reveal ${visible ? "is-visible" : ""} ${className}`}
    >
      {children}
    </div>
  );
}

export function StoryActions({ secondary = "resume-builder", className = "" }) {
  const exploreResume = secondary === "resume-builder";

  return (
    <div className={`flex flex-wrap items-center gap-3 ${className}`}>
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] shadow-[var(--shadow-sm)] transition hover:bg-[var(--cta-hover)]"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        Back to Dashboard
      </Link>

      <Link
        to={exploreResume ? "/resume-builder" : "/job-matcher"}
        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
      >
        {exploreResume ? (
          <FilePenLine size={15} aria-hidden="true" />
        ) : (
          <GitCompareArrows size={15} aria-hidden="true" />
        )}
        {exploreResume ? "Explore Resume Builder" : "Explore Job Matcher"}
      </Link>
    </div>
  );
}

export function StoryHero({
  sectionLabel,
  headline,
  supportingText,
  previewLabel,
  secondaryAction = "resume-builder",
  accentGraphic = null,
}) {
  return (
    <section className="cs-enter relative overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-10 lg:p-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-[var(--accent-soft)] blur-3xl"
      />
      <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.75fr)]">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
              <Clock size={12} aria-hidden="true" />
              Coming Soon
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
              <Info size={12} aria-hidden="true" />
              {previewLabel || "Illustrative Preview Only"}
            </span>
          </div>

          <p className="text-xs font-semibold tracking-widest text-[var(--text-muted)] uppercase">
            {sectionLabel}
          </p>

          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
            {headline}
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
            {supportingText}
          </p>

          <StoryActions secondary={secondaryAction} className="pt-1" />
        </div>

        {accentGraphic && (
          <div className="hidden lg:flex lg:justify-end" aria-hidden="true">
            {accentGraphic}
          </div>
        )}
      </div>
    </section>
  );
}

export function SceneHeader({ step, title, description }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-xs font-semibold tracking-widest text-[var(--accent)] uppercase">
          {step}
        </p>
        <h2 className="mt-1 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">
          {title}
        </h2>
        {description && (
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </div>

      <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-muted)]">
        Preview data · Fictional example
      </span>
    </div>
  );
}

export function StoryFooterBanner({ message, secondaryAction = "job-matcher" }) {
  return (
    <StoryReveal>
      <section className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 text-center shadow-[var(--shadow-sm)] sm:p-10">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
          <Clock size={12} aria-hidden="true" />
          Coming Soon
        </span>

        <h2 className="mx-auto mt-4 max-w-xl text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
          {message}
        </h2>

        <p className="mx-auto mt-2.5 max-w-lg text-sm text-[var(--text-secondary)]">
          All visualizations on this page use illustrative preview data only. Meanwhile, continue building resumes and matching jobs inside your active workspace.
        </p>

        <div className="mt-6 flex justify-center">
          <StoryActions secondary={secondaryAction} className="justify-center" />
        </div>
      </section>
    </StoryReveal>
  );
}
