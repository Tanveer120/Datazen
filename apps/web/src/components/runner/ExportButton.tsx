import { useState } from "react";
import { api } from "@/lib/api";
import { useRunnerStore } from "@/stores/useRunnerStore";
import { toast } from "@/stores/useToastStore";

interface ExportButtonProps {
  reportId: number;
  disabled?: boolean;
}

export default function ExportButton({ reportId, disabled }: ExportButtonProps) {
  const [exporting, setExporting] = useState(false);
  const { parameters, filterTree, sorts, selectedColumns, largeInputs } = useRunnerStore();

  const handleExport = async () => {
    setExporting(true);

    try {
      // Build filter tree with large input markers
      let effectiveFilterTree = filterTree;
      if (Object.keys(largeInputs).length > 0 && filterTree) {
        effectiveFilterTree = injectLargeInputMarkers(filterTree, largeInputs);
      }

      // Request a download token
      const res = await api.post(`/api/reports/${reportId}/export`, {
        parameters,
        filterTree: effectiveFilterTree ?? undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
        selectedColumns: selectedColumns.length > 0 ? selectedColumns : undefined,
      });

      const { downloadUrl } = res.data as { downloadUrl: string; expiresIn: number };
      const fullUrl = downloadUrl.startsWith("/") ? downloadUrl : `/${downloadUrl}`;

      // Create an invisible <a> tag and click it to trigger the download natively.
      // This avoids triggering the beforeunload event which shows the "Leave site?" popup.
      const a = document.createElement("a");
      a.href = fullUrl;
      a.download = "";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      // When responseType is 'blob', error response data is also a Blob — try to parse it
      let msg = err instanceof Error ? err.message : "Export failed";
      if (axiosErr.response?.data instanceof Blob) {
        try {
          const text = await axiosErr.response.data.text();
          const parsed = JSON.parse(text);
          msg = parsed?.error?.message ?? msg;
        } catch { /* use fallback msg */ }
      } else if (axiosErr.response?.data?.error?.message) {
        msg = axiosErr.response.data.error.message;
      }
      toast.error(msg);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="inline-flex items-center gap-2 font-body">
      <button
        onClick={handleExport}
        disabled={disabled || exporting}
        className="btn btn-secondary"
        title="Export results to XLSX"
      >
        {exporting ? (
          <span className="flex items-center gap-2">
            <span className="inline-block w-4 h-4 border-2 border-ink-tertiary border-t-transparent rounded-full animate-spin" />
            Exporting...
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <svg className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M8 2v8M4 6l4 4 4-4M2 12h12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Export XLSX
          </span>
        )}
      </button>
    </div>
  );
}

// ---------- Helper: inject large input markers ----------

interface FilterCondition {
  type: "condition";
  fieldKey: string;
  operator: string;
  value?: unknown;
  value2?: unknown;
}

interface FilterGroup {
  type: "group";
  logic: "AND" | "OR";
  children: (FilterCondition | FilterGroup)[];
}

type FilterNode = FilterCondition | FilterGroup;

function injectLargeInputMarkers(
  node: FilterNode,
  largeInputs: Record<string, string[]>
): FilterNode {
  if (node.type === "condition") {
    const vals = largeInputs[node.fieldKey];
    if (vals && vals.length > 0 && (node.operator === "IN" || node.operator === "NOT_IN")) {
      return { ...node, value: ["__LARGE_INPUT__"] };
    }
    return node;
  }
  return {
    ...node,
    children: node.children.map((c) => injectLargeInputMarkers(c, largeInputs)),
  };
}
