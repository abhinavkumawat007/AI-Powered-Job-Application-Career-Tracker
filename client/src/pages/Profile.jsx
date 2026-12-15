import { useEffect, useState } from "react";
import {
  MapPin,
  BriefcaseBusiness,
  Settings,
  Mail,
  Code2,
  ExternalLink,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import api, { setStoredUser } from "../services/api";

function Profile() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const fetchProfile = async () => {
      try {
        const response = await api.get("/api/auth/profile");
        if (active) {
          setUser(response.data.user);
          setStoredUser(response.data.user);
        }
      } catch (err) {
        console.error("Failed to load profile:", err);
        if (active) {
          setError(err.response?.data?.message || "Failed to load profile");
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

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-[var(--text-muted)]">Loading profile...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-[var(--error)]">{error}</p>
      </div>
    );
  }

  const skills = user?.profile?.skills || [];
  const firstName = user?.name?.charAt(0)?.toUpperCase() || "U";
  const githubUrl = user?.profile?.github?.trim();
  const linkedinUrl = user?.profile?.linkedin?.trim();

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs text-[var(--text-muted)]">Account</p>
          <h1 className="mt-1 text-3xl font-semibold">Profile</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            Your professional profile information.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate("/settings")}
          className="flex w-fit items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--cta-fg)] transition hover:bg-[var(--cta-hover)]"
        >
          <Settings size={16} />
          Edit Profile
        </button>
      </div>

      {/* Profile Card */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-sm)] sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--cta-bg)] text-2xl font-semibold text-[var(--cta-fg)]">
            {firstName}
          </div>

          <h2 className="mt-5 text-2xl font-semibold">{user?.name}</h2>

          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {user?.profile?.headline || "Career Explorer"}
          </p>
        </div>

        {/* Information */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-3">
              <Mail size={17} className="text-[var(--text-muted)]" />

              <div className="min-w-0">
                <p className="text-xs text-[var(--text-muted)]">Email</p>
                <p className="mt-1 truncate text-sm text-[var(--text-primary)]">
                  {user?.email}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
            <div className="flex items-center gap-3">
              <MapPin size={17} className="text-[var(--text-muted)]" />

              <div className="min-w-0">
                <p className="text-xs text-[var(--text-muted)]">Location</p>
                <p className="mt-1 truncate text-sm text-[var(--text-primary)]">
                  {user?.profile?.location || "Not added"}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Skills */}
        <div className="mt-6">
          <div className="flex items-center gap-2">
            <BriefcaseBusiness
              size={17}
              className="text-[var(--text-muted)]"
            />
            <h3 className="text-sm font-medium">Skills</h3>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {skills.length > 0 ? (
              skills.map((skill, index) => (
                <span
                  key={index}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)]"
                >
                  {skill}
                </span>
              ))
            ) : (
              <p className="text-sm text-[var(--text-muted)]">
                No skills added yet.
              </p>
            )}
          </div>
        </div>

        {/* Links */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <ProfileLinkCard
            icon={Code2}
            label="GitHub"
            url={githubUrl}
          />
          <ProfileLinkCard
            icon={ExternalLink}
            label="LinkedIn"
            url={linkedinUrl}
          />
        </div>
      </section>
    </div>
  );
}

function ProfileLinkCard({ icon: Icon, label, url }) {
  const content = (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 transition hover:bg-[var(--surface-hover)]">
      <Icon size={18} className="shrink-0 text-[var(--text-muted)]" />
      <div className="min-w-0">
        <p className="text-xs text-[var(--text-muted)]">{label}</p>
        <p className="mt-1 truncate text-sm text-[var(--text-primary)]">
          {url || "Not added"}
        </p>
      </div>
    </div>
  );

  if (!url) {
    return content;
  }

  return (
    <a href={url} target="_blank" rel="noreferrer">
      {content}
    </a>
  );
}

export default Profile;
