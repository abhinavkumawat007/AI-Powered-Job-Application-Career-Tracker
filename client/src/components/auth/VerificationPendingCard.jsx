import { useEffect, useState } from "react";
import { MailCheck, RefreshCw, ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import api from "../../services/api";
import { formatAuthError } from "../../utils/authValidation";

const COOLDOWN_SECONDS = 60;

function VerificationPendingCard({
  email,
  initialMessage = "",
  onBackToLogin,
}) {
  const [cooldown, setCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [feedback, setFeedback] = useState(initialMessage);
  const [error, setError] = useState("");

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleResend = async () => {
    if (!email || resending || cooldown > 0) return;

    try {
      setResending(true);
      setError("");
      setFeedback("");
      const response = await api.post("/api/auth/resend-verification", { email });
      setFeedback(
        response.data?.message ||
          "Verification instructions have been sent. Please check your inbox."
      );
      setCooldown(COOLDOWN_SECONDS);
    } catch (err) {
      setError(
        formatAuthError(
          err,
          "Unable to resend verification email right now. Please try again shortly."
        )
      );
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
          <MailCheck size={20} aria-hidden="true" />
        </div>
        <div className="space-y-1 text-sm">
          <p className="font-medium text-[var(--text-primary)]">
            Verify your email to continue
          </p>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            If an eligible pending account exists for{" "}
            <span className="font-medium text-[var(--text-primary)]">{email}</span>,
            we sent a single-use verification link. Open the link in your inbox, then sign in.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]"
        >
          {feedback}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]"
        >
          {error}
        </div>
      )}

      <div className="space-y-3">
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0 || !email}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw size={15} className={resending ? "animate-spin" : ""} aria-hidden="true" />
          <span>
            {resending
              ? "Sending..."
              : cooldown > 0
                ? `Resend available in ${cooldown}s`
                : "Resend verification email"}
          </span>
        </button>

        {onBackToLogin ? (
          <button
            type="button"
            onClick={onBackToLogin}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Sign In</span>
          </button>
        ) : (
          <Link
            to="/login"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
          >
            <ArrowLeft size={15} aria-hidden="true" />
            <span>Back to Sign In</span>
          </Link>
        )}
      </div>

      <p className="text-center text-xs text-[var(--text-muted)]">
        Didn&apos;t see it? Check spam or promotions folders, or verify your email address spelling.
      </p>
    </div>
  );
}

export default VerificationPendingCard;
