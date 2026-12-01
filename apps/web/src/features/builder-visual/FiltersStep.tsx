/**
 * Filters Step — Define filter fields from selected columns
 */

import { useVisualBuilderStore } from "@/stores/useVisualBuilderStore";
import { Trash2 } from "lucide-react";

export default function FiltersStep() {
  const { columns, filterFields, addFilterField, updateFilterField, removeFilterField } =
    useVisualBuilderStore();

  const availableColumns = columns.filter(
    (c) => !filterFields.some((f) => f.sourceAlias === c.sourceAlias && f.columnName === c.columnName)
  );

  const handleAddFilter = (sourceAlias: string, columnName: string) => {
    const col = columns.find((c) => c.sourceAlias === sourceAlias && c.columnName === columnName);
    if (!col) return;
    addFilterField({
      sourceAlias,
      columnName,
      fieldKey: col.resultAlias.toLowerCase(),
      displayLabel: col.displayLabel,
      dataxDataType: col.dataxDataType,
      isCaseInsensitive: col.dataxDataType === "TEXT",
      operators: ["EQ", "LIKE"],
      displayOrder: filterFields.length + 1,
    });
  };

  if (columns.length === 0) {
    return (
      <div className="text-center py-12 text-ink-tertiary font-bold text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
        Go to Columns step and select at least one column before defining filters.
      </div>
    );
  }

  return (
    <div className="space-y-6 font-body">
      <div>
        <h3 className="text-xl font-bold font-heading text-ink-primary mb-2">Filter Fields</h3>
        <p className="text-sm text-ink-secondary font-bold">
          Define which columns users can filter on at runtime.
        </p>
      </div>

      {/* Add filter dropdown */}
      {availableColumns.length > 0 && (
        <div className="flex items-center gap-3">
          <select
            className="sketch-select flex-1 font-bold"
            value=""
            onChange={(e) => {
              const [alias, ...colParts] = e.target.value.split("|");
              if (alias) handleAddFilter(alias, colParts.join("|"));
            }}
          >
            <option value="">+ Add filter from column...</option>
            {availableColumns.map((c) => (
              <option key={`${c.sourceAlias}|${c.columnName}`} value={`${c.sourceAlias}|${c.columnName}`}>
                {c.sourceAlias}.{c.columnName} — {c.displayLabel}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Filter fields list */}
      {filterFields.length > 0 ? (
        <div className="border-2 border-sketch-border-divider rounded-md overflow-hidden bg-surface-paper">
          <table className="sketch-table w-full">
            <thead>
              <tr className="bg-surface-raised border-b-2 border-sketch-border-divider">
                <th className="px-4 py-3 text-left font-bold">Field Key</th>
                <th className="px-4 py-3 text-left font-bold">Source.Column</th>
                <th className="px-4 py-3 text-left font-bold">Label</th>
                <th className="px-4 py-3 text-left font-bold">Type</th>
                <th className="px-4 py-3 text-left font-bold">Operators</th>
                <th className="px-4 py-3 text-center font-bold">CI</th>
                <th className="px-4 py-3 w-12"></th>
              </tr>
            </thead>
            <tbody>
              {filterFields.map((f, idx) => (
                <tr
                  key={idx}
                  className="border-b-2 border-sketch-border-light last:border-0 hover:bg-surface-hover"
                >
                  <td className="px-4 py-3 font-mono font-bold text-sm text-ink-primary">{f.fieldKey}</td>
                  <td className="px-4 py-3 font-mono font-bold text-sm text-ink-secondary">
                    {f.sourceAlias}.{f.columnName}
                  </td>
                  <td className="px-4 py-3 font-bold">{f.displayLabel}</td>
                  <td className="px-4 py-3 font-bold text-ink-secondary">{f.dataxDataType}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {f.operators.map((op) => (
                        <span key={op} className="sketch-tag font-mono text-xs">
                          {op}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      checked={f.isCaseInsensitive}
                      onChange={(e) => updateFilterField(idx, { isCaseInsensitive: e.target.checked })}
                      className="sketch-checkbox"
                    />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      onClick={() => removeFilterField(idx)}
                      className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-md font-bold text-ink-tertiary py-8 text-center border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
          No filter fields defined. Users will not be able to filter this report.
        </p>
      )}
    </div>
  );
}
