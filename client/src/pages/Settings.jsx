import { useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Save,
  Lock,
  Palette,
  ShieldCheck,
  MailCheck,
  Link2,
} from "lucide-react";
import api, { setAuthSession, setStoredUser } from "../services/api";
import ThemeSwitcher from "../components/ThemeSwitcher";
import PasswordField from "../components/auth/PasswordField";
import GoogleSignInButton from "../components/auth/GoogleSignInButton";
import { formatAuthError, validateNewPassword } from "../utils/authValidation";

function Settings() {
  const [form, setForm] = useState({
    name: "",
    email: "",
    headline: "",
    location: "",
    skills: "",
    github: "",
    linkedin: "",
  });

  const [accountSecurity, setAccountSecurity] = useState({
    verificationStatus: "unknown",
    hasLocalPassword: true,
    googleLinked: false,
  });

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
  });

  const [setPassForm, setSetPassForm] = useState({
    newPassword: "",
    confirmPassword: "",
    googleCredential: "",
  });

  const [linkPassword, setLinkPassword] = useState("");
  const [linkingGoogle, setLinkingGoogle] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [sendingSetupEmail, setSendingSetupEmail] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [settingInitialPassword, setSettingInitialPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchProfile = async () => {
      try {
        const response = await api.get("/api/auth/profile");
        const user = response.data.user;

        if (active) {
          setForm({
            name: user.name || "",
            email: user.email || "",
            headline: user.profile?.headline || "",
            location: user.profile?.location || "",
            skills: user.profile?.skills?.join(", ") || "",
            github: user.profile?.github || "",
            linkedin: user.profile?.linkedin || "",
          });

          setAccountSecurity({
            verificationStatus:
              user.verificationStatus || (user.emailVerified ? "verified" : "unknown"),
            hasLocalPassword: user.hasLocalPassword !== false,
            googleLinked: Boolean(user.googleLinked),
          });

          setStoredUser(user);
        }
      } catch (err) {
        if (active) {
          setError(formatAuthError(err, "Failed to load settings"));
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    fetchProfile();

    return () => {
      active = false;
    };
  }, []);

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value,
    });
  };

  const handlePasswordChange = (e) => {
    setPasswordForm({
      ...passwordForm,
      [e.target.name]: e.target.value,
    });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();

    try {
      setSaving(true);
      setMessage("");
      setError("");

      const response = await api.put("/api/auth/profile", {
        name: form.name,
        headline: form.headline,
        location: form.location,
        skills: form.skills,
        github: form.github,
        linkedin: form.linkedin,
      });

      setStoredUser(response.data.user);
      setMessage("Profile updated successfully.");
    } catch (err) {
      setError(formatAuthError(err, "Failed to update profile."));
    } finally {
      setSaving(false);
    }
  };

  const handleSendAccountVerification = async () => {
    if (sendingVerify) return;
    try {
      setSendingVerify(true);
      setError("");
      setMessage("");
      const response = await api.post("/api/auth/send-verification");
      setMessage(
        response.data?.message || "Verification email sent. Please check your inbox."
      );
    } catch (err) {
      setError(formatAuthError(err, "Failed to send verification email."));
    } finally {
      setSendingVerify(false);
    }
  };

  const handleLinkGoogleCredential = async (credential) => {
    if (linkingGoogle) return;

    if (accountSecurity.hasLocalPassword && !linkPassword) {
      setError("Enter your current password first, then click the Google button to link.");
      return;
    }

    try {
      setLinkingGoogle(true);
      setError("");
      setMessage("");

      const response = await api.post("/api/auth/link-google", {
        credential,
        currentPassword: linkPassword,
      });

      const updatedUser = response.data.user;
      if (updatedUser) {
        setStoredUser(updatedUser);
        setAccountSecurity((prev) => ({
          ...prev,
          googleLinked: Boolean(updatedUser.googleLinked),
        }));
      }
      setLinkPassword("");
      setMessage(response.data?.message || "Google account linked successfully.");
    } catch (err) {
      setError(formatAuthError(err, "Unable to link Google account."));
    } finally {
      setLinkingGoogle(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();

    const passwordErr = validateNewPassword(passwordForm.newPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }

    try {
      setChangingPassword(true);
      setMessage("");
      setError("");

      const response = await api.put("/api/auth/change-password", passwordForm);

      if (response.data?.token && response.data?.user) {
        setAuthSession(response.data.token, response.data.user);
      }

      setMessage(response.data.message || "Password changed successfully.");
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
      });
    } catch (err) {
      setError(formatAuthError(err, "Failed to change password."));
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSetInitialPassword = async (e) => {
    e.preventDefault();
    if (settingInitialPassword) return;

    const passwordErr = validateNewPassword(setPassForm.newPassword);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }

    if (setPassForm.newPassword !== setPassForm.confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!setPassForm.googleCredential) {
      setError(
        "Complete recent Google reauthentication below (or request an email setup link) before setting a password."
      );
      return;
    }

    try {
      setSettingInitialPassword(true);
      setError("");
      setMessage("");

      const response = await api.post("/api/auth/set-password", {
        newPassword: setPassForm.newPassword,
        googleCredential: setPassForm.googleCredential,
      });

      if (response.data?.token && response.data?.user) {
        setAuthSession(response.data.token, response.data.user);
        setAccountSecurity((prev) => ({
          ...prev,
          hasLocalPassword: response.data.user.hasLocalPassword !== false,
        }));
      }

      setSetPassForm({ newPassword: "", confirmPassword: "", googleCredential: "" });
      setMessage(response.data?.message || "Password set successfully.");
    } catch (err) {
      setError(formatAuthError(err, "Failed to set local password."));
    } finally {
      setSettingInitialPassword(false);
    }
  };

  const handleSendPasswordSetupEmail = async () => {
    if (sendingSetupEmail || !form.email) return;
    try {
      setSendingSetupEmail(true);
      setError("");
      setMessage("");
      const response = await api.post("/api/auth/forgot-password", {
        email: form.email,
      });
      setMessage(
        response.data?.message ||
          "Check your inbox for a single-use password setup link."
      );
    } catch (err) {
      setError(formatAuthError(err, "Unable to send password setup email."));
    } finally {
      setSendingSetupEmail(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Loading settings...</p>
      </div>
    );
  }

  const verificationBadge =
    accountSecurity.verificationStatus === "verified"
      ? {
          label: "Email Verified",
          className:
            "border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]",
        }
      : accountSecurity.verificationStatus === "pending"
        ? {
            label: "Verification Pending",
            className:
              "border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]",
          }
        : {
            label: "Unverified (Legacy Account)",
            className:
              "border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]",
          };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)]">
          <SettingsIcon size={18} />
        </div>

        <div>
          <p className="text-xs text-[var(--text-muted)]">Account</p>
          <h1 className="text-2xl font-semibold">Settings</h1>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/20 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]"
        >
          {error}
        </div>
      )}

      {message && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/20 bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]"
        >
          {message}
        </div>
      )}

      {/* Theme Preferences */}
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--text-primary)]">
            <Palette size={17} />
          </div>
          <div>
            <h2 className="font-semibold">Appearance</h2>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              Choose Light, Dark, or follow your system preference.
            </p>
          </div>
        </div>

        <ThemeSwitcher />
      </section>

      {/* Account Verification & Google Linking */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--text-primary)]">
              <ShieldCheck size={17} />
            </div>
            <div>
              <h2 className="font-semibold">Account Security & Verification</h2>
              <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                Confirm email ownership and manage connected sign-in methods.
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${verificationBadge.className}`}
          >
            <MailCheck size={13} aria-hidden="true" />
            {verificationBadge.label}
          </span>
        </div>

        {accountSecurity.verificationStatus !== "verified" && (
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:flex-row sm:items-center">
            <div className="text-sm">
              <p className="font-medium text-[var(--text-primary)]">
                Verify your email address
              </p>
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                Your legacy email status is currently unconfirmed. Send a verification link to{" "}
                <span className="font-medium text-[var(--text-primary)]">{form.email}</span>.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSendAccountVerification}
              disabled={sendingVerify}
              className="shrink-0 rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
            >
              {sendingVerify ? "Sending..." : "Send Verification Email"}
            </button>
          </div>
        )}

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Link2 size={16} className="text-[var(--text-secondary)]" aria-hidden="true" />
              <div>
                <h3 className="text-sm font-medium text-[var(--text-primary)]">
                  Google Sign-In
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  {accountSecurity.googleLinked
                    ? "Your account is linked to a verified Google identity."
                    : "Link your Google account after confirming your current password."}
                </p>
              </div>
            </div>

            {accountSecurity.googleLinked && (
              <span className="rounded-full border border-[var(--success)]/30 bg-[var(--success-soft)] px-3 py-1 text-xs font-medium text-[var(--success)]">
                Linked
              </span>
            )}
          </div>

          {!accountSecurity.googleLinked && (
            <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
              {accountSecurity.hasLocalPassword && (
                <PasswordField
                  label="Current Password to Confirm"
                  name="linkPassword"
                  value={linkPassword}
                  onChange={(e) => setLinkPassword(e.target.value)}
                  required={false}
                  disabled={linkingGoogle}
                />
              )}

              <div>
                <GoogleSignInButton
                  onCredential={handleLinkGoogleCredential}
                  disabled={linkingGoogle}
                  text="continue_with"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Profile Information */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
        <h2 className="font-semibold">Profile Information</h2>
        <p className="mt-1 text-xs text-[var(--text-muted)]">
          Update your professional information.
        </p>

        <form onSubmit={handleSaveProfile} className="mt-6 space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium">Name</label>
              <input
                name="name"
                value={form.name}
                onChange={handleChange}
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
              />
            </div>

            <div>
              <label className="text-sm font-medium">Email</label>
              <input
                value={form.email}
                disabled
                className="mt-2 w-full cursor-not-allowed rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-muted)] outline-none opacity-75"
              />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium">Professional Headline</label>
            <input
              name="headline"
              value={form.headline}
              onChange={handleChange}
              placeholder="e.g. Full Stack Developer"
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
            />
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium">Location</label>
              <input
                name="location"
                value={form.location}
                onChange={handleChange}
                placeholder="e.g. Jaipur, India"
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>

            <div>
              <label className="text-sm font-medium">Skills</label>
              <input
                name="skills"
                value={form.skills}
                onChange={handleChange}
                placeholder="React, Node.js, MongoDB"
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                Separate skills with commas.
              </p>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium">GitHub</label>
              <input
                name="github"
                value={form.github}
                onChange={handleChange}
                placeholder="https://github.com/..."
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>

            <div>
              <label className="text-sm font-medium">LinkedIn</label>
              <input
                name="linkedin"
                value={form.linkedin}
                onChange={handleChange}
                placeholder="https://linkedin.com/in/..."
                className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </form>
      </section>

      {/* Password */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)]">
            <Lock size={17} />
          </div>

          <div>
            <h2 className="font-semibold">
              {accountSecurity.hasLocalPassword ? "Change Password" : "Set a Local Password"}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {accountSecurity.hasLocalPassword
                ? "Update your password. Changing your password signs out older sessions."
                : "Optional for Google accounts. Requires recent Google reauthentication or an email setup link."}
            </p>
          </div>
        </div>

        {accountSecurity.hasLocalPassword ? (
          <form onSubmit={handleChangePassword} className="mt-6 space-y-5">
            <PasswordField
              label="Current Password"
              name="currentPassword"
              value={passwordForm.currentPassword}
              onChange={handlePasswordChange}
              autoComplete="current-password"
              disabled={changingPassword}
            />

            <PasswordField
              label="New Password"
              name="newPassword"
              value={passwordForm.newPassword}
              onChange={handlePasswordChange}
              autoComplete="new-password"
              showGuidance
              disabled={changingPassword}
            />

            <button
              type="submit"
              disabled={changingPassword}
              className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
            >
              <Lock size={16} />
              {changingPassword ? "Updating..." : "Change Password"}
            </button>
          </form>
        ) : (
          <div className="mt-6 space-y-5">
            <form onSubmit={handleSetInitialPassword} className="space-y-4">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
                <p className="text-xs text-[var(--text-secondary)]">
                  Step 1: Confirm recent Google sign-in ownership before adding a password.
                </p>
                <div className="max-w-xs">
                  <GoogleSignInButton
                    onCredential={(cred) =>
                      setSetPassForm((prev) => ({ ...prev, googleCredential: cred }))
                    }
                    disabled={settingInitialPassword}
                    text="continue_with"
                  />
                </div>
                {setPassForm.googleCredential && (
                  <p className="text-xs font-medium text-[var(--success)]">
                    Fresh Google verification captured. You can set your password now.
                  </p>
                )}
              </div>

              <PasswordField
                label="New Local Password"
                name="newPassword"
                value={setPassForm.newPassword}
                onChange={(e) =>
                  setSetPassForm((prev) => ({ ...prev, newPassword: e.target.value }))
                }
                autoComplete="new-password"
                showGuidance
                disabled={settingInitialPassword}
              />

              <PasswordField
                label="Confirm Local Password"
                name="confirmPassword"
                value={setPassForm.confirmPassword}
                onChange={(e) =>
                  setSetPassForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                }
                autoComplete="new-password"
                disabled={settingInitialPassword}
                error={
                  setPassForm.confirmPassword &&
                  setPassForm.newPassword !== setPassForm.confirmPassword
                    ? "Passwords do not match."
                    : ""
                }
              />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={settingInitialPassword}
                  className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
                >
                  <Lock size={16} />
                  {settingInitialPassword ? "Setting password..." : "Set Local Password"}
                </button>

                <button
                  type="button"
                  onClick={handleSendPasswordSetupEmail}
                  disabled={sendingSetupEmail}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
                >
                  {sendingSetupEmail
                    ? "Sending setup email..."
                    : "Or send password setup link via email"}
                </button>
              </div>
            </form>
          </div>
        )}
      </section>
    </div>
  );
}

export default Settings;
