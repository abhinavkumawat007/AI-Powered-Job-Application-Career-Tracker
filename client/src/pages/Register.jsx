import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ArrowRight, Mail, User as UserIcon } from "lucide-react";
import api, { getAuthToken, setAuthSession } from "../services/api";
import AuthLayout from "../components/auth/AuthLayout";
import PasswordField from "../components/auth/PasswordField";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import VerificationPendingCard from "../components/auth/VerificationPendingCard";
import {
  formatAuthError,
  isValidEmailFormat,
  validateNewPassword,
} from "../utils/authValidation";

function Register() {
  const navigate = useNavigate();
  const existingToken = getAuthToken();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [pendingMessage, setPendingMessage] = useState("");

  if (existingToken) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleRegister = async (e) => {
    e.preventDefault();
    if (loading || googleLoading) return;

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName) {
      setError("Please enter your full name.");
      return;
    }

    if (!isValidEmailFormat(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    const passwordErr = validateNewPassword(password);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await api.post("/api/auth/register", {
        name: cleanName,
        email: cleanEmail,
        password,
      });

      setPendingEmail(cleanEmail);
      setPendingMessage(
        response.data?.message ||
          "Check your inbox to complete verification before signing in."
      );
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(
        formatAuthError(
          err,
          "Unable to create account right now. Please try again."
        )
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleCredential = async (credential) => {
    if (loading || googleLoading) return;

    try {
      setGoogleLoading(true);
      setError("");

      const response = await api.post("/api/auth/google", { credential });
      setAuthSession(response.data.token, response.data.user);
      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(formatAuthError(err, "Google Sign-In failed. Please try again."));
    } finally {
      setGoogleLoading(false);
    }
  };

  if (pendingEmail) {
    return (
      <AuthLayout
        title="Check your email"
        subtitle="One quick confirmation step before signing in."
        badge="Verification Sent"
      >
        <VerificationPendingCard
          email={pendingEmail}
          initialMessage={pendingMessage}
        />
      </AuthLayout>
    );
  }

  const busy = loading || googleLoading;

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start tracking applications and improving ATS readiness."
      badge="Get Started"
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Sign in
          </Link>
        </>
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

      <div className="space-y-5">
        <GoogleSignInButton
          onCredential={handleGoogleCredential}
          disabled={busy}
          text="signup_with"
        />

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[var(--border)]" />
          <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            or sign up with email
          </span>
          <div className="flex-grow border-t border-[var(--border)]" />
        </div>

        <form onSubmit={handleRegister} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="register-name"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Full Name
            </label>
            <div className="relative mt-1.5">
              <UserIcon
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                id="register-name"
                type="text"
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                autoComplete="name"
                required
                disabled={busy}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="register-email"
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
                id="register-email"
                type="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                disabled={busy}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] py-2.5 pl-10 pr-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--accent-soft)] disabled:opacity-60"
              />
            </div>
          </div>

          <PasswordField
            label="Password"
            name="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            showGuidance
            disabled={busy}
          />

          <PasswordField
            label="Confirm Password"
            name="confirmPassword"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            disabled={busy}
            error={
              confirmPassword && password !== confirmPassword
                ? "Passwords do not match."
                : ""
            }
          />

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>
              {loading
                ? "Creating account..."
                : googleLoading
                  ? "Verifying with Google..."
                  : "Create Account"}
            </span>
            {!busy && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}

export default Register;
