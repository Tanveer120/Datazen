interface CompatibilityBannerProps {
  status: "COMPATIBLE" | "NEEDS_REVIEW" | "INVALID";
  issues: Array<{
    rule: string;
    severity: "INFO" | "WARNING" | "ERROR";
    message: string;
  }>;
  onDismiss?: () => void;
}

export default function CompatibilityBanner({ status, issues, onDismiss }: CompatibilityBannerProps) {
  if (status === "COMPATIBLE" || issues.length === 0) return null;

  const hasErrors = issues.some((i) => i.severity === "ERROR");

  return (
    <div className={`border-2 rounded-md px-5 py-4 mb-4 font-body shadow-card ${
      hasErrors ? "bg-status-error-bg border-[rgba(192,57,43,0.3)]" : "bg-status-warning-bg border-[rgba(204,132,0,0.3)]"
    }`}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <svg
              className="w-5 h-5 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke={hasErrors ? "var(--status-error)" : "var(--status-warning)"}
              strokeWidth="1.5"
            >
              <circle cx="8" cy="8" r="6" />
              <path d="M8 5v3.5M8 10.5v.5" strokeLinecap="round" />
            </svg>
            <span className={`text-md font-bold font-heading ${
              hasErrors ? "text-status-error" : "text-status-warning"
            }`}>
              {hasErrors ? "Template Incompatible" : "Template Needs Review"}
            </span>
          </div>
          <ul className="space-y-1 ml-7">
            {issues.map((issue, idx) => (
              <li key={idx} className="text-sm font-bold text-ink-secondary list-disc">
                {issue.message}
              </li>
            ))}
          </ul>
          {!hasErrors && (
            <p className="text-sm font-bold text-ink-tertiary mt-3 ml-7">
              Auto-repairs have been applied. Review and run to see results.
            </p>
          )}
        </div>
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="p-1 text-ink-tertiary hover:text-ink-primary shrink-0 hover:bg-surface-hover rounded-md transition-colors"
          >
            <svg className="w-5 h-5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
