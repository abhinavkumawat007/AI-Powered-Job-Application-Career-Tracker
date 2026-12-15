import { useEffect, useState } from "react";
import {
  Settings as SettingsIcon,
  Save,
  Lock,
  Palette,
} from "lucide-react";
import api, { setStoredUser } from "../services/api";
import ThemeSwitcher from "../components/ThemeSwitcher";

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

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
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

          setStoredUser(user);
        }
      } catch (err) {
        console.error("Failed to load settings:", err);
        if (active) {
          setError(err.response?.data?.message || "Failed to load settings");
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
      console.error("Profile update error:", err);
      setError(err.response?.data?.message || "Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();

    try {
      setChangingPassword(true);
      setMessage("");
      setError("");

      const response = await api.put("/api/auth/change-password", passwordForm);

      setMessage(response.data.message || "Password changed successfully.");
      setPasswordForm({
        currentPassword: "",
        newPassword: "",
      });
    } catch (err) {
      console.error("Password change error:", err);
      setError(err.response?.data?.message || "Failed to change password.");
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Loading settings...</p>
      </div>
    );
  }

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
        <div className="rounded-xl border border-red-500/20 bg-[var(--error-soft)] px-4 py-3 text-sm text-[var(--error)]">
          {error}
        </div>
      )}

      {message && (
        <div className="rounded-xl border border-emerald-500/20 bg-[var(--success-soft)] px-4 py-3 text-sm text-[var(--success)]">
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
            <h2 className="font-semibold">Change Password</h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Update your account password.
            </p>
          </div>
        </div>

        <form onSubmit={handleChangePassword} className="mt-6 space-y-5">
          <div>
            <label className="text-sm font-medium">Current Password</label>
            <input
              type="password"
              name="currentPassword"
              value={passwordForm.currentPassword}
              onChange={handlePasswordChange}
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <div>
            <label className="text-sm font-medium">New Password</label>
            <input
              type="password"
              name="newPassword"
              value={passwordForm.newPassword}
              onChange={handlePasswordChange}
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
            />
          </div>

          <button
            type="submit"
            disabled={changingPassword}
            className="flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 py-3 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)] disabled:opacity-50"
          >
            <Lock size={16} />
            {changingPassword ? "Updating..." : "Change Password"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default Settings;
