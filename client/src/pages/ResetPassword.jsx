import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, KeyRound, AlertTriangle } from "lucide-react";
import api from "../services/api";
import AuthLayout from "../components/auth/AuthLayout";
import PasswordField from "../components/auth/PasswordField";
import { formatAuthError, validateNewPassword } from "../utils/authValidation";

function ResetPassword() {
  const [searchParams] = useSearchParams();
  // Capture token in component memory only; scrub URL immediately.
  const [token] = useState(() => (searchParams.get("token") || "").trim());
  const [isClaimIntent] = useState(() => searchParams.get("intent") === "claim");

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading || !token) return;

    const passwordErr = validateNewPassword(newPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      setError("");
      await api.post("/api/auth/reset-password", { token, newPassword });
      setNewPassword("");
      setConfirmPassword("");
      setCompleted(true);
    } catch (err) {
      setError(
        formatAuthError(
          err,
          "This reset link is invalid, expired, or has already been used."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title={isClaimIntent ? "Set your account password" : "Choose a new password"}
      subtitle={
        isClaimIntent
          ? "Confirm ownership of your email by setting a fresh password."
          : "Enter a new password for your CareerAI account."
      }
      badge={isClaimIntent ? "Claim Account" : "Reset Password"}
      footer={
        <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
          Back to Sign In
        </Link>
      }
    >
      {!token && !completed ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-4 text-sm text-[var(--warning)]"
          >
            <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              This page requires a valid password recovery link from your email.
            </div>
          </div>

          <Link
            to="/forgot-password"
            className="flex w-full items-center justify-center rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
          >
            Request a New Reset Link
          </Link>
        </div>
      ) : completed ? (
        <div className="space-y-5">
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-4 text-sm text-[var(--success)]"
          >
            <CheckCircle2 size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">Password updated successfully</p>
              <p className="mt-1 text-xs opacity-90">
                Older sessions have been signed out. Sign in with your new password to continue.
              </p>
            </div>
          </div>

          <Link
            to="/login"
            className="flex w-full items-center justify-center rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
          >
            Sign In Now
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]"
            >
              {error}
            </div>
          )}

          <PasswordField
            label="New Password"
            name="newPassword"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            showGuidance
            disabled={loading}
          />

          <PasswordField
            label="Confirm New Password"
            name="confirmPassword"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            disabled={loading}
            error={
              confirmPassword && newPassword !== confirmPassword
                ? "Passwords do not match."
                : ""
            }
          />

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <KeyRound size={15} aria-hidden="true" />
            <span>{loading ? "Updating password..." : "Update Password"}</span>
          </button>
        </form>
      )}
    </AuthLayout>
  );
}

export default ResetPassword;
