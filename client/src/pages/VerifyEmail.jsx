import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, MailCheck, AlertTriangle, ShieldCheck } from "lucide-react";
import api from "../services/api";
import AuthLayout from "../components/auth/AuthLayout";
import PasswordField from "../components/auth/PasswordField";
import VerificationPendingCard from "../components/auth/VerificationPendingCard";
import {
  formatAuthError,
  isValidEmailFormat,
  validateNewPassword,
} from "../utils/authValidation";

function VerifyEmail() {
  const [searchParams] = useSearchParams();
  // Capture token in memory only, never localStorage, and never consume automatically on GET/mount.
  const [token] = useState(() => (searchParams.get("token") || "").trim());
  const [status, setStatus] = useState(() => (token ? "confirm" : "missing"));
  const [credentialMode, setCredentialMode] = useState("confirm_existing");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [error, setError] = useState("");
  const [resendEmail, setResendEmail] = useState("");
  const [submittedResendEmail, setSubmittedResendEmail] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined" && window.location.search) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleConfirmVerify = async (e) => {
    e.preventDefault();
    if (!token || status === "verifying") return;

    if (credentialMode === "confirm_existing") {
      if (!password) {
        setError("Enter the password you used at sign-up, or choose 'Set a fresh password' below.");
        return;
      }
    } else {
      const pwdErr = validateNewPassword(newPassword);
      if (pwdErr) {
        setError(pwdErr);
        return;
      }
      if (newPassword !== confirmNewPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    try {
      setStatus("verifying");
      setError("");
      await api.post(
        "/api/auth/verify-email",
        credentialMode === "confirm_existing"
          ? { token, password }
          : { token, newPassword }
      );
      setPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setStatus("success");
    } catch (err) {
      const code = err?.response?.data?.code;
      if (code === "PASSWORD_MISMATCH") {
        setStatus("confirm");
        setError(
          formatAuthError(
            err,
            "Password does not match. Switch to 'Set a fresh password' if someone else initiated this signup."
          )
        );
        return;
      }

      setStatus("failed");
      setError(
        formatAuthError(
          err,
          "Verification link is invalid or expired. Request a new verification email below."
        )
      );
    }
  };

  const handleStartResend = (e) => {
    e.preventDefault();
    const clean = resendEmail.trim().toLowerCase();
    if (!isValidEmailFormat(clean)) {
      setError("Please enter a valid email address.");
      return;
    }
    setError("");
    setSubmittedResendEmail(clean);
  };

  if (submittedResendEmail) {
    return (
      <AuthLayout
        title="Request verification email"
        subtitle="Use the control below to send a fresh confirmation link."
        badge="Verification Recovery"
      >
        <VerificationPendingCard email={submittedResendEmail} />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={
        status === "success"
          ? "Email verified"
          : status === "failed" || status === "missing"
            ? "Verification link needed"
            : "Confirm email & credentials"
      }
      subtitle={
        status === "success"
          ? "Your email address is confirmed."
          : status === "confirm" || status === "verifying"
            ? "Confirm your password or establish a fresh one to activate your account safely."
            : "Open your verification link from your inbox or request a fresh one."
      }
      badge="Email Verification"
      footer={
        <Link to="/login" className="font-medium text-[var(--accent)] hover:underline">
          Back to Sign In
        </Link>
      }
    >
      {(status === "confirm" || status === "verifying") && (
        <form onSubmit={handleConfirmVerify} className="space-y-4" noValidate>
          <div className="flex items-start gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <MailCheck size={20} aria-hidden="true" />
            </div>
            <div className="text-xs leading-relaxed text-[var(--text-secondary)]">
              To prevent unauthorized pre-registration hijacking, your verification link only activates when you confirm your signup password or set a fresh password of your own.
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Credential verification method"
            className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={credentialMode === "confirm_existing"}
              onClick={() => {
                setCredentialMode("confirm_existing");
                setError("");
              }}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                credentialMode === "confirm_existing"
                  ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Confirm signup password
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={credentialMode === "set_fresh"}
              onClick={() => {
                setCredentialMode("set_fresh");
                setError("");
              }}
              className={`rounded-lg px-3 py-2 text-xs font-medium transition ${
                credentialMode === "set_fresh"
                  ? "bg-[var(--surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              Set fresh password
            </button>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="rounded-xl border border-[var(--error)]/30 bg-[var(--error-soft)] px-4 py-3 text-xs text-[var(--error)]"
            >
              {error}
            </div>
          )}

          {credentialMode === "confirm_existing" ? (
            <PasswordField
              label="Password Used at Sign-Up"
              name="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={status === "verifying"}
            />
          ) : (
            <div className="space-y-4">
              <div className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <span>
                  Did not recognize this signup? Choosing a fresh password overwrites any unverified pending credential.
                </span>
              </div>

              <PasswordField
                label="Fresh Password"
                name="newPassword"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                showGuidance
                disabled={status === "verifying"}
              />

              <PasswordField
                label="Confirm Fresh Password"
                name="confirmNewPassword"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                autoComplete="new-password"
                disabled={status === "verifying"}
                error={
                  confirmNewPassword && newPassword !== confirmNewPassword
                    ? "Passwords do not match."
                    : ""
                }
              />
            </div>
          )}

          <button
            type="submit"
            disabled={status === "verifying"}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {status === "verifying"
              ? "Verifying email..."
              : credentialMode === "set_fresh"
                ? "Verify & Set Fresh Password"
                : "Confirm & Verify Email"}
          </button>
        </form>
      )}

      {status === "success" && (
        <div className="space-y-5">
          <div
            role="status"
            className="flex items-start gap-3 rounded-xl border border-[var(--success)]/30 bg-[var(--success-soft)] p-4 text-sm text-[var(--success)]"
          >
            <CheckCircle2 size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">Email verified successfully</p>
              <p className="mt-1 text-xs opacity-90">
                You can now sign in to your CareerAI workspace.
              </p>
            </div>
          </div>

          <Link
            to="/login"
            className="flex w-full items-center justify-center rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
          >
            Continue to Sign In
          </Link>
        </div>
      )}

      {(status === "failed" || status === "missing") && (
        <div className="space-y-5">
          <div
            role="alert"
            className="flex items-start gap-3 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-4 text-sm text-[var(--warning)]"
          >
            <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              {error || "This verification page requires a valid token link from your email."}
            </div>
          </div>

          <form onSubmit={handleStartResend} className="space-y-3" noValidate>
            <label
              htmlFor="verify-resend-email"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Need a new verification link?
            </label>
            <input
              id="verify-resend-email"
              type="email"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
              placeholder="you@example.com"
              required
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--border-strong)]"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
            >
              Continue to Resend Verification
            </button>
          </form>
        </div>
      )}
    </AuthLayout>
  );
}

export default VerifyEmail;
