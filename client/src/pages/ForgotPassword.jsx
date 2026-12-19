import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Mail, Send } from "lucide-react";
import api from "../services/api";
import AuthLayout from "../components/auth/AuthLayout";
import { formatAuthError, isValidEmailFormat } from "../utils/authValidation";

function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmailFormat(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      const response = await api.post("/api/auth/forgot-password", {
        email: cleanEmail,
      });
      setSubmittedMessage(
        response.data?.message ||
          "If an account exists for that email, password recovery instructions have been sent."
      );
    } catch (err) {
      setError(
        formatAuthError(
          err,
          "Unable to send password recovery email right now."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your account email and we will send recovery instructions if an account exists."
      badge="Account Recovery"
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          <span>Back to Sign In</span>
        </Link>
      }
    >
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="mb-5 rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]"
        >
          {error}
        </div>
      )}

      {submittedMessage ? (
        <div className="space-y-5">
          <div
            role="status"
            className="rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] px-4 py-3.5 text-sm text-[var(--success)]"
          >
            {submittedMessage}
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            Reset links expire after 30 minutes and can only be used once. Completing a reset signs out older sessions.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="forgot-email"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Email Address
            </label>
            <div className="relative mt-1.5">
              <Mail
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                id="forgot-email"
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                disabled={loading}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send size={15} aria-hidden="true" />
            <span>{loading ? "Sending instructions..." : "Send Reset Link"}</span>
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

export default ForgotPassword;
