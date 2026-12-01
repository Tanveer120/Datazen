import { useState } from "react";
import { useBuilderStore } from "@/stores/useBuilderStore";
import { Play, AlertTriangle, CheckCircle } from "lucide-react";

export default function TestPanel() {
  const filterFields = useBuilderStore((s) => s.filterFields);
  const parameters = useBuilderStore((s) => s.parameters);
  const testResult = useBuilderStore((s) => s.testResult);
  const testLoading = useBuilderStore((s) => s.testLoading);
  const runTest = useBuilderStore((s) => s.runTest);

  const allBinds = [...filterFields.map((f) => f.expression.replace(":", "")), ...parameters.map((p) => p.paramName)];
  const [paramValues, setParamValues] = useState<Record<string, string>>({});

  const handleTest = () => {
    const params: Record<string, unknown> = {};
    for (const key of allBinds) {
      const val = paramValues[key];
      if (val !== undefined && val !== "") {
        params[key] = val;
      }
    }
    runTest(params);
  };

  return (
    <div className="space-y-4 font-body">
      {allBinds.length > 0 && (
        <div className="p-4 bg-surface-raised rounded-md border-2 border-sketch-border-divider">
          <h4 className="text-md font-bold text-ink-primary mb-3">Parameter Values</h4>
          <div className="grid grid-cols-2 gap-4">
            {allBinds.map((key) => (
              <div key={key}>
                <label className="block text-xs text-ink-tertiary font-bold mb-1 font-mono">{key}</label>
                <input
                  type="text"
                  value={paramValues[key] ?? ""}
                  onChange={(e) => setParamValues((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder="(enter value)"
                  className="sketch-input w-full px-3 py-1.5 font-mono text-sm"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={handleTest}
        disabled={testLoading}
        className="btn btn-primary"
      >
        <Play size={16} className="mr-1" />
        {testLoading ? "Running..." : "Run Test"}
      </button>

      {testResult && (
        <div className="space-y-3">
          <div className="flex items-center gap-4 text-sm font-bold">
            <span className="flex items-center gap-1.5 text-status-success">
              <CheckCircle size={16} /> {testResult.rowCount} rows
            </span>
            <span className="text-ink-secondary font-mono">{testResult.elapsedMs}ms</span>
            {testResult.truncated && (
              <span className="flex items-center gap-1.5 text-status-warning">
                <AlertTriangle size={16} /> Truncated at 100 rows
              </span>
            )}
          </div>

          {testResult.rows.length > 0 && (
            <div className="overflow-auto max-h-[400px] border-2 border-sketch-border-divider rounded-md bg-surface-paper shadow-card">
              <table className="sketch-table w-full text-sm">
                <thead className="sticky top-0 bg-surface-raised z-10 border-b-2 border-sketch-border-divider">
                  <tr className="text-ink-primary font-bold">
                    {testResult.columns.map((col, cIdx) => (
                      <th key={`${col.name}_${cIdx}`} className="text-left px-3 py-2 whitespace-nowrap">
                        {col.name}
                        <span className="text-ink-tertiary ml-2 font-mono text-xs">({col.dbType})</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {testResult.rows.slice(0, 50).map((row, ri) => (
                    <tr key={ri} className="border-b-2 border-sketch-border-light hover:bg-surface-hover">
                      {testResult.columns.map((col, cIdx) => (
                        <td key={`${col.name}_${cIdx}`} className="px-3 py-2 text-ink-primary font-mono max-w-[200px] truncate">
                          {String((row as Record<string, unknown>)[col.name] ?? "")}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
