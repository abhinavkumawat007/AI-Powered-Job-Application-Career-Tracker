import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Mail } from "lucide-react";
import api, { getAuthToken, setAuthSession } from "../services/api";
import AuthLayout from "../components/auth/AuthLayout";
import PasswordField from "../components/auth/PasswordField";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import VerificationPendingCard from "../components/auth/VerificationPendingCard";
import { formatAuthError, isValidEmailFormat } from "../utils/authValidation";

function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const existingToken = getAuthToken();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState("");

  if (existingToken) {
    return <Navigate to="/dashboard" replace />;
  }

  const redirectTarget =
    typeof location.state?.from === "string" && location.state.from.startsWith("/")
      ? location.state.from
      : "/dashboard";

  const handleLogin = async (e) => {
    e.preventDefault();
    if (loading || googleLoading) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmailFormat(cleanEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const response = await api.post("/api/auth/login", {
        email: cleanEmail,
        password,
      });

      setAuthSession(response.data.token, response.data.user);
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      const code = err?.response?.data?.code;
      if (err?.response?.status === 403 && code === "EMAIL_NOT_VERIFIED") {
        setPendingVerificationEmail(cleanEmail);
        setError("");
        return;
      }
      setError(formatAuthError(err, "Unable to sign in. Please try again."));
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
      navigate(redirectTarget, { replace: true });
    } catch (err) {
      setError(formatAuthError(err, "Google Sign-In failed. Please try again."));
    } finally {
      setGoogleLoading(false);
    }
  };

  if (pendingVerificationEmail) {
    return (
      <AuthLayout
        title="Verify your email"
        subtitle="Your account needs email confirmation before you can access the workspace."
        badge="Verification Required"
      >
        <VerificationPendingCard
          email={pendingVerificationEmail}
          onBackToLogin={() => {
            setPendingVerificationEmail("");
            setPassword("");
          }}
        />
      </AuthLayout>
    );
  }

  const busy = loading || googleLoading;

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your CareerAI workspace."
      badge="Sign In"
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link
            to="/register"
            className="font-medium text-[var(--accent)] hover:underline"
          >
            Create one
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
          text="continue_with"
        />

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[var(--border)]" />
          <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
            or continue with email
          </span>
          <div className="flex-grow border-t border-[var(--border)]" />
        </div>

        <form onSubmit={handleLogin} className="space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-email"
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
                id="login-email"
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
            autoComplete="current-password"
            disabled={busy}
            rightLabelAction={
              <Link
                to="/forgot-password"
                className="text-xs font-medium text-[var(--accent)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)] rounded"
              >
                Forgot password?
              </Link>
            }
          />

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <span>
              {loading
                ? "Signing in..."
                : googleLoading
                  ? "Verifying with Google..."
                  : "Sign In"}
            </span>
            {!busy && <ArrowRight size={16} aria-hidden="true" />}
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}

export default Login;
