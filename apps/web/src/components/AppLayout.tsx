import { useState, useEffect } from "react";
import { Link, useLocation, Outlet, useNavigate } from "react-router-dom";
import { useAuthStore } from "../stores/useAuthStore";
import { TopBar } from "./TopBar";
import {
  LayoutDashboard,
  FileText,
  Bookmark,
  Settings,
  Database,
  Users,
  ScrollText,
  ChevronLeft,
  ChevronRight,
  LogOut,
  PenTool
} from "lucide-react";

const navItems = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/reports", label: "Reports", icon: FileText },
  { to: "/reports/templates", label: "My Templates", icon: Bookmark },
] as const;

const adminNavItems = [
  { to: "/reports/new", label: "Report Builder", permission: "role.manage", icon: PenTool },
  { to: "/data-sources", label: "Data Sources", permission: "datasource.manage", icon: Database },
  { to: "/admin/users", label: "Users & Roles", permission: "user.manage", icon: Users },
  { to: "/admin/audit", label: "Audit", permission: "role.manage", icon: ScrollText },
] as const;

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const [sidebarOpen, setSidebarOpen] = useState(true);

  // SSE subscription for instant notifications (e.g. maintenance mode)
  useEffect(() => {
    if (!user) return;

    const eventSource = new EventSource("/api/events", { withCredentials: true });

    eventSource.addEventListener("MAINTENANCE_MODE", (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.enabled && !user.permissions.includes("role.manage")) {
          // Immediately log out if not a system admin
          logout();
          navigate("/login?maintenance=1", { replace: true });
        }
      } catch { /* ignore parse error */ }
    });

    return () => {
      eventSource.close();
    };
  }, [user, logout]);

  const isActive = (path: string) =>
    location.pathname === path || location.pathname.startsWith(path + "/");

  const initials = (user?.displayName || user?.username || "U")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-screen overflow-hidden bg-canvas font-body">
      {/* ── Sidebar ── */}
      <aside
        className={`flex flex-col border-r-2 border-sketch-border-light bg-surface-paper transition-all duration-300 ease-spring shrink-0 ${sidebarOpen ? "w-64" : "w-16"
          }`}
      >
        {/* Logo area */}
        <div className="flex items-center h-16 px-4 border-b-2 border-sketch-border-divider">
          {sidebarOpen && (
            <Link to="/" className="flex items-center gap-2 flex-1 min-w-0">
              <h1 className="text-4xl font-logo font-bold text-ink-dark tracking-wide">
                DataZen
              </h1>
            </Link>
          )}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-surface-hover text-ink-secondary transition-colors shrink-0"
            title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          >
            {sidebarOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>
        </div>

        {/* Nav links */}
        <nav className="flex-1 py-4 overflow-y-auto">
          <div className="px-3 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-md transition-all duration-200 ${isActive(item.to)
                    ? "sketch-nav-active"
                    : "text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
                    }`}
                >
                  <Icon size={20} className="shrink-0" strokeWidth={isActive(item.to) ? 2.5 : 2} />
                  {sidebarOpen && <span>{item.label}</span>}
                </Link>
              );
            })}
          </div>

          {/* Admin section */}
          {adminNavItems.some(
            (item) => !item.permission || user?.permissions.includes(item.permission)
          ) && (
              <>
                {sidebarOpen && (
                  <div className="section-heading px-6 mt-6 mb-2">ADMINISTRATION</div>
                )}
                {!sidebarOpen && (
                  <div className="my-4 mx-4 border-t-2 border-sketch-border-divider border-dashed" />
                )}
                <div className="px-3 space-y-1">
                  {adminNavItems
                    .filter(
                      (item) => !item.permission || user?.permissions.includes(item.permission)
                    )
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.to}
                          to={item.to}
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-md transition-all duration-200 ${isActive(item.to)
                            ? "sketch-nav-active"
                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
                            }`}
                        >
                          <Icon size={20} className="shrink-0" strokeWidth={isActive(item.to) ? 2.5 : 2} />
                          {sidebarOpen && <span>{item.label}</span>}
                        </Link>
                      );
                    })}
                </div>
              </>
            )}

          {/* Settings at the bottom of nav */}
          {sidebarOpen && user?.permissions.includes("role.manage") && (
            <div className="mt-8 px-3">
              <Link
                to="/admin"
                className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-md transition-all duration-200 ${isActive("/admin") && location.pathname === "/admin"
                  ? "sketch-nav-active"
                  : "text-ink-secondary hover:bg-surface-hover hover:text-ink-primary"
                  }`}
              >
                <Settings size={20} className="shrink-0" strokeWidth={isActive("/admin") && location.pathname === "/admin" ? 2.5 : 2} />
                <span>Settings</span>
              </Link>
            </div>
          )}
        </nav>

        {/* User section at bottom */}
        <div className="border-t-2 border-sketch-border-divider p-4">
          {sidebarOpen ? (
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full border-2 border-ink-dark flex items-center justify-center text-ink-dark font-heading text-sm font-bold shrink-0 bg-surface-paper">
                  {initials}
                </div>
                <div className="min-w-0 leading-tight">
                  <p className="text-md font-bold text-ink-primary truncate font-heading">
                    {user?.displayName || user?.username || "John Doe"}
                  </p>
                  <p className="text-sm text-ink-secondary truncate">
                    {user?.permissions?.[0] === "role.manage" ? "Administrator" : "User"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => logout()}
                className="ml-2 shrink-0 p-2 text-ink-secondary hover:text-status-error rounded-md hover:bg-surface-hover transition-colors"
                title="Sign out"
              >
                <LogOut size={18} />
              </button>
            </div>
          ) : (
            <button
              onClick={() => logout()}
              className="w-full flex items-center justify-center py-2 text-ink-secondary hover:text-status-error rounded-md hover:bg-surface-hover transition-colors"
              title="Sign out"
            >
              <LogOut size={20} />
            </button>
          )}
        </div>
      </aside>

      {/* ── Main content ── */}
      <div className="flex-1 flex flex-col overflow-hidden bg-canvas">
        {/* Top bar */}
        <TopBar />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
