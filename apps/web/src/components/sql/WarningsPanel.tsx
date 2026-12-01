import { useBuilderStore } from "@/stores/useBuilderStore";
import { AlertTriangle, CheckCircle, Info, XCircle } from "lucide-react";

export default function WarningsPanel() {
  const describeResult = useBuilderStore((s) => s.describeResult);
  const describeLoading = useBuilderStore((s) => s.describeLoading);

  if (describeLoading) {
    return (
      <div className="p-4 text-sm font-bold text-ink-secondary">
        <span className="animate-pulse">Running describe...</span>
      </div>
    );
  }

  if (!describeResult) {
    return (
      <div className="p-4 text-sm font-bold text-ink-tertiary">
        No describe results yet. Paste SQL and click Describe.
      </div>
    );
  }

  const { success, errors, warnings } = describeResult;
  const wrappabilityClass = describeResult.wrappability?.classification ?? "UNKNOWN";

  return (
    <div className="space-y-2 p-3 font-body">
      <div className="flex items-center gap-2 text-sm font-bold">
        {success ? (
          <CheckCircle size={16} className="text-status-success" />
        ) : (
          <XCircle size={16} className="text-status-error" />
        )}
        <span className={success ? "text-status-success" : "text-status-error"}>
          {success ? "Describe succeeded" : "Describe failed"}
        </span>
        {wrappabilityClass && (
          <span className={`ml-3 px-2 py-0.5 rounded-md text-xs font-bold border-2 ${
            wrappabilityClass === "WRAP-CLEAN"
              ? "bg-status-success-bg border-[rgba(46,139,87,0.3)] text-status-success"
              :             wrappabilityClass === "WRAP-PERF-CAVEAT"
              ? "bg-status-warning-bg border-[rgba(204,132,0,0.3)] text-status-warning"
              : "bg-status-error-bg border-[rgba(192,57,43,0.3)] text-status-error"
          }`}>
            {wrappabilityClass}
          </span>
        )}
      </div>
      {errors.map((err, i) => (
        <div key={i} className="flex items-start gap-2 text-sm font-bold text-status-error">
          <XCircle size={14} className="mt-0.5 shrink-0" />
          <span>{err}</span>
        </div>
      ))}
      {warnings.map((warn, i) => (
        <div key={i} className="flex items-start gap-2 text-sm font-bold text-status-warning">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <span>{warn}</span>
        </div>
      ))}
      {describeResult.columns.length > 0 && (
        <div className="flex items-start gap-2 text-sm font-bold text-status-info">
          <Info size={14} className="mt-0.5 shrink-0" />
          <span>{describeResult.columns.length} column(s) discovered, {describeResult.bindNames.length} bind(s) found</span>
        </div>
      )}
    </div>
  );
}
