import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuthStore } from "../../stores/useAuthStore";
import { toast } from "../../stores/useToastStore";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const login = useAuthStore((s) => s.login);

  const isMaintenance = searchParams.get("maintenance") === "1";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(username, password);
      navigate("/");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Login failed";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-canvas relative overflow-hidden font-body">
      <div className="w-full max-w-md p-10 bg-surface-paper border-2 border-sketch-border-light rounded-xl shadow-lg animate-scale-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-7xl font-logo text-ink-dark inline-block mb-2">
            DataZen
          </h1>
          <p className="text-lg text-ink-secondary font-body mt-2">
            Internal Oracle Reporting Platform
          </p>
        </div>

        {isMaintenance && (
          <div className="mb-6 p-4 bg-status-error/10 border-l-4 border-status-error text-status-error font-bold rounded-r-md animate-fade-in">
            <h3 className="text-lg mb-1 flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
              Maintenance Mode
            </h3>
            <p className="text-sm font-body">Site is under maintenance will resume services shortly.</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6" aria-label="Sign in to DataZen">

          <div>
            <label className="block text-md font-bold text-ink-secondary mb-2">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="sketch-input w-full px-4 py-3 text-lg"
              required
              autoFocus
            />
          </div>

          <div>
            <label className="block text-md font-bold text-ink-secondary mb-2">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="sketch-input w-full px-4 py-3 text-lg"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            aria-label={loading ? "Signing in..." : "Sign In"}
            className="btn-run w-full justify-center py-3 text-lg mt-4"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>
      </div>
    </div>
  );
}
