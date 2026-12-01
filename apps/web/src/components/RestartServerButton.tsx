import { useState } from "react";
import { RotateCw, CheckCircle2, AlertCircle } from "lucide-react";
import { api } from "@/lib/api";

export function RestartServerButton() {
  const [status, setStatus] = useState<"idle" | "restarting" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const handleRestart = async () => {
    if (status === "restarting") return;

    const confirmed = window.confirm(
      "Are you sure you want to restart the backend API and frontend session? Active unsaved edits will be preserved if previously saved."
    );
    if (!confirmed) return;

    setStatus("restarting");
    setErrorMessage("");

    try {
      // Trigger API restart
      await api.post("/api/admin/restart").catch(() => {
        // Even if the connection drops immediately upon shutdown, consider it triggered
      });

      // Poll until API comes back online
      let attempts = 0;
      const maxAttempts = 20;
      const pollInterval = setInterval(async () => {
        attempts++;
        try {
          const res = await fetch("/health", { cache: "no-store" });
          if (res.ok) {
            clearInterval(pollInterval);
            setStatus("success");
            setTimeout(() => {
              window.location.reload();
            }, 1000);
          }
        } catch {
          if (attempts >= maxAttempts) {
            clearInterval(pollInterval);
            setStatus("success"); // Assume restarted and trigger reload
            setTimeout(() => {
              window.location.reload();
            }, 1200);
          }
        }
      }, 1000);
    } catch (err: unknown) {
      setStatus("error");
      setErrorMessage(err instanceof Error ? err.message : "Failed to restart");
      setTimeout(() => setStatus("idle"), 4000);
    }
  };

  return (
    <button
      onClick={handleRestart}
      disabled={status === "restarting"}
      className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 text-xs font-heading font-bold transition-all shadow-sketch-sm active:translate-y-0.5 ${
        status === "restarting"
          ? "border-amber-500 bg-amber-50 text-amber-700 cursor-wait animate-pulse"
          : status === "success"
          ? "border-emerald-600 bg-emerald-50 text-emerald-700"
          : status === "error"
          ? "border-rose-500 bg-rose-50 text-rose-700"
          : "border-sketch-border-light bg-surface-paper hover:bg-surface-hover text-ink-primary hover:border-ink-dark"
      }`}
      title={
        status === "restarting"
          ? "Restarting servers and reconnecting..."
          : status === "error"
          ? errorMessage
          : "Click to restart backend & reload frontend"
      }
    >
      <RotateCw
        size={14}
        strokeWidth={2.5}
        className={status === "restarting" ? "animate-spin text-amber-600" : "text-ink-secondary"}
      />
      <span>
        {status === "restarting"
          ? "Restarting..."
          : status === "success"
          ? "Reloading..."
          : status === "error"
          ? "Error"
          : "Restart Servers"}
      </span>
      {status === "success" && <CheckCircle2 size={13} className="text-emerald-600 ml-0.5" />}
      {status === "error" && <AlertCircle size={13} className="text-rose-600 ml-0.5" />}
    </button>
  );
}
