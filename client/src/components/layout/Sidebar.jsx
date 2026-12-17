import { useEffect } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight, LogOut, Sparkles, X } from "lucide-react";
import { NAV_GROUPS, isNavItemActive } from "../../routes/navigation";
import { clearAuthStorage } from "../../services/api";
import { useResumeSession } from "../../context/ResumeContext";

function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { clearResumeFile } = useResumeSession();

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        onCloseMobile();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const handleLogout = () => {
    clearResumeFile();
    clearAuthStorage("logout");
    onCloseMobile();
    navigate("/login");
  };

  const renderNavContent = (isCollapsed, isMobileDrawer) => (
    <div className="flex h-full flex-col bg-[var(--surface)] text-[var(--text-primary)]">
      {/* Brand */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-[var(--border)] ${
          isCollapsed ? "justify-center px-3" : "justify-between px-4"
        }`}
      >
        <NavLink
          to="/dashboard"
          onClick={() => isMobileDrawer && onCloseMobile()}
          className="flex min-w-0 items-center gap-3"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] shadow-[var(--shadow-sm)]">
            <Sparkles size={17} />
          </div>

          {!isCollapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                CareerAI
              </p>
              <p className="truncate text-[11px] text-[var(--text-muted)]">
                Career workspace
              </p>
            </div>
          )}
        </NavLink>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] lg:hidden"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Scrollable Navigation Groups */}
      <nav
        aria-label="Primary navigation"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.id}>
            {!isCollapsed && (
              <p className="mb-2 px-3 text-[10px] font-semibold tracking-[0.12em] text-[var(--text-muted)] uppercase">
                {group.label}
              </p>
            )}

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item, location.pathname);

                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => isMobileDrawer && onCloseMobile()}
                    title={isCollapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      isCollapsed ? "justify-center" : ""
                    } ${
                      active
                        ? "bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[var(--shadow-sm)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon size={18} className="shrink-0" />

                    {!isCollapsed && (
                      <>
                        <span className="min-w-0 flex-1 truncate">
                          {item.label}
                        </span>

                        {item.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              active
                                ? "bg-[var(--accent)] text-[var(--accent-foreground)]"
                                : "border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--text-muted)]"
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}

              {group.id === "account" && (
                <button
                  type="button"
                  onClick={handleLogout}
                  title={isCollapsed ? "Logout" : undefined}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--text-secondary)] transition hover:bg-[var(--error-soft)] hover:text-[var(--error)] ${
                    isCollapsed ? "justify-center" : ""
                  }`}
                >
                  <LogOut size={18} className="shrink-0" />
                  {!isCollapsed && <span>Logout</span>}
                </button>
              )}
            </div>
          </div>
        ))}
      </nav>

      {/* Desktop Collapse Toggle */}
      {!isMobileDrawer && (
        <div className="shrink-0 border-t border-[var(--border)] p-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            {isCollapsed ? (
              <ChevronRight size={17} />
            ) : (
              <>
                <ChevronLeft size={17} />
                <span>Collapse</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-[var(--border)] transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen ${
          collapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        {renderNavContent(collapsed, false)}
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Mobile Slide-Over Drawer */}
      <aside
        aria-label="Mobile navigation drawer"
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-[var(--border)] shadow-[var(--shadow-lg)] transition-transform duration-200 lg:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
        }`}
      >
        {renderNavContent(false, true)}
      </aside>
    </>
  );
}

export default Sidebar;
