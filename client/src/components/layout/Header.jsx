import { Menu } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import ThemeSwitcher from "../ThemeSwitcher";
import { getRouteMetadata } from "../../routes/navigation";
import { getStoredUser } from "../../services/api";

function Header({ onOpenMobileMenu }) {
  const location = useLocation();
  const navigate = useNavigate();

  const user = getStoredUser() || { name: "User" };
  const firstName = user.name?.split(" ")[0] || "User";
  const initial = firstName.charAt(0).toUpperCase() || "U";

  const { sectionTitle, pageTitle } = getRouteMetadata(location.pathname);

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)]/85 px-3 backdrop-blur-xl sm:gap-4 sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] lg:hidden"
        >
          <Menu size={18} />
        </button>

        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-[var(--text-muted)]">
            {sectionTitle}
          </p>
          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {pageTitle}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <ThemeSwitcher />

        <div className="hidden h-7 w-px bg-[var(--border)] sm:block" />

        <button
          type="button"
          onClick={() => navigate("/profile")}
          aria-label="Open profile"
          className="flex items-center gap-2.5 rounded-xl px-1.5 py-1 transition hover:bg-[var(--surface-hover)]"
        >
          <div className="hidden text-right sm:block">
            <p className="max-w-[140px] truncate text-xs font-medium text-[var(--text-primary)]">
              {user.name || "User"}
            </p>
            <p className="max-w-[140px] truncate text-[10px] text-[var(--text-muted)]">
              {user.profile?.headline || "Career Explorer"}
            </p>
          </div>

          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--cta-bg)] text-xs font-semibold text-[var(--cta-fg)]">
            {initial}
          </span>
        </button>
      </div>
    </header>
  );
}

export default Header;
