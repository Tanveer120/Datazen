import { Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "../stores/useAuthStore";

export function RequireAuth() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function RequirePermission({ permission }: { permission: string }) {
  const user = useAuthStore((s) => s.user);
  if (!user?.permissions.includes(permission)) {
    return (
      <div className="p-8 text-center text-ink-secondary font-bold font-body">
        You don't have permission to access this page.
      </div>
    );
  }
  return <Outlet />;
}
