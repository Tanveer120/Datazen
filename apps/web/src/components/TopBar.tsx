import { Search, Bell, HelpCircle } from "lucide-react";
import { useAuthStore } from "@/stores/useAuthStore";

export function TopBar() {
  const user = useAuthStore((s) => s.user);
  const initials = (user?.displayName || user?.username || "JD")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // Breadcrumb was removed

  return (
    <header className="flex items-center justify-between px-6 py-4 border-b-2 border-sketch-border-divider bg-surface-paper shrink-0">
      {/* Search - Centered to match image */}
      <div className="flex-1 flex justify-center">
        <div className="relative w-full max-w-lg">
          <Search
            size={18}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-tertiary pointer-events-none"
            strokeWidth={2}
          />
          <input
            type="text"
            placeholder="Search reports, fields, templates..."
            className="w-full pl-10 pr-12 py-2 text-md rounded-md border-2 border-sketch-border-light bg-surface-paper focus:outline-none focus:border-ink-dark focus:ring-2 focus:ring-ink-faint transition-all font-body text-ink-primary placeholder:text-ink-tertiary"
          />
          <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
            <span className="border-2 border-sketch-border-divider rounded px-1.5 text-xs text-ink-tertiary font-mono font-bold">
              /
            </span>
          </div>
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-4 ml-6 shrink-0">
        <button
          className="relative p-2 rounded-full text-ink-secondary hover:bg-surface-hover hover:text-ink-primary transition-colors"
          title="Notifications"
        >
          <Bell size={20} strokeWidth={2} />
          <span className="absolute top-1 right-1 w-4 h-4 bg-ink-dark text-text-inverse text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-surface-paper">
            3
          </span>
        </button>

        <button
          className="p-2 rounded-full text-ink-secondary hover:bg-surface-hover hover:text-ink-primary transition-colors"
          title="Help"
        >
          <HelpCircle size={20} strokeWidth={2} />
        </button>

        {/* Avatar block */}
        <div className="flex items-center gap-3 ml-2 pl-4 border-l-2 border-sketch-border-divider">
          <div className="w-10 h-10 rounded-full border-2 border-ink-dark flex items-center justify-center text-ink-dark font-heading text-sm font-bold bg-surface-paper">
            {initials}
          </div>
          <div className="hidden sm:block leading-tight w-48">
            <p className="text-md font-bold text-ink-primary font-heading truncate">
              {user?.displayName || user?.username || "John Doe"}
            </p>
            <p className="text-sm text-ink-secondary">
              {user?.permissions?.[0] === "role.manage" ? "Administrator" : "User"}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
