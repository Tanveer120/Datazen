import { useState } from "react";
import type { ExecutionResult } from "@/stores/useRunnerStore";

function formatValue(val: unknown, dbType?: string): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object" && typeof (val as Record<string, unknown>).getData === "function") {
    return "[LOB]";
  }
  if (dbType === "DATE" || dbType === "TIMESTAMP") {
    try {
      return new Date(val as string | number).toLocaleString();
    } catch {
      return String(val);
    }
  }
  if (typeof val === "number") {
    return val.toLocaleString();
  }
  return String(val);
}

interface DataTableProps {
  result: ExecutionResult;
}

export default function DataTable({ result }: DataTableProps) {
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const handleSort = (colName: string) => {
    if (sortCol === colName) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(colName);
      setSortDir("asc");
    }
  };

  let rows = [...result.rows];
  if (sortCol) {
    rows.sort((a, b) => {
      const av = a[sortCol];
      const bv = b[sortCol];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
  }

  if (result.rows.length === 0) {
    return (
      <div className="p-12 text-center text-ink-tertiary text-md font-body">
        No rows returned
      </div>
    );
  }

  return (
    <div className="overflow-x-auto h-full">
      <table className="sketch-table" role="grid" aria-label="Report results">
        <thead>
          <tr>
            {result.columns.map((col, ci) => (
              <th
                key={`${col.name}_${ci}`}
                onClick={() => handleSort(col.name)}
                aria-sort={sortCol === col.name ? sortDir === "asc" ? "ascending" : "descending" : "none"}
                className="cursor-pointer hover:text-ink-light select-none"
              >
                <div className="flex items-center gap-1">
                  <span>{col.name}</span>
                  {sortCol === col.name && (
                    <span className="text-ink-light">{sortDir === "asc" ? "\u2191" : "\u2193"}</span>
                  )}
                  <span className="ml-2 text-ink-faint font-normal text-xs opacity-70">({col.dbType})</span>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri}>
              {result.columns.map((col, ci) => (
                <td
                  key={`${col.name}_${ci}`}
                  className="max-w-[300px] truncate"
                  title={formatValue(row[col.name], col.dbType)}
                >
                  {formatValue(row[col.name], col.dbType)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
