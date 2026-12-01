import { useToastStore, type Toast } from "@/stores/useToastStore";
import { CheckCircle, AlertCircle, Info, X } from "lucide-react";

const ICONS = {
  success: <CheckCircle className="w-5 h-5 text-status-success" />,
  error: <AlertCircle className="w-5 h-5 text-status-error" />,
  info: <Info className="w-5 h-5 text-ink-secondary" />,
};

const BG_COLORS = {
  success: "bg-surface-paper/95 border-status-success",
  error: "bg-surface-paper/95 border-status-error",
  info: "bg-surface-paper/95 border-sketch-border-dark",
};

function ToastMessage({ toast }: { toast: Toast }) {
  const removeToast = useToastStore((s) => s.removeToast);

  return (
    <div
      className={`pointer-events-auto w-full max-w-sm flex items-start gap-3 p-4 border-2 rounded-md shadow-card transition-all duration-300 font-body backdrop-blur-md ${BG_COLORS[toast.type]}`}
    >
      <div className="shrink-0 mt-0.5">{ICONS[toast.type]}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-ink-primary whitespace-pre-wrap break-words">
          {toast.message}
        </p>
      </div>
      <button
        onClick={() => removeToast(toast.id)}
        className="shrink-0 text-ink-tertiary hover:text-ink-primary transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);

  return (
    <div className="fixed top-0 right-4 pt-2 z-[9999] flex flex-col gap-3 pointer-events-none w-full max-w-sm">
      {toasts.map((t) => (
        <ToastMessage key={t.id} toast={t} />
      ))}
    </div>
  );
}
