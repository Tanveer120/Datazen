/**
 * Sorting Step — Define default sort order
 */

import { useVisualBuilderStore } from "@/stores/useVisualBuilderStore";
import { Trash2 } from "lucide-react";

export default function SortingStep() {
  const { columns, defaultSort, addSort, removeSort } = useVisualBuilderStore();

  const sortableColumns = columns.filter(
    (c) => c.isSortable && !defaultSort.some((s) => s.resultAlias === c.resultAlias)
  );

  const handleAdd = (resultAlias: string) => {
    addSort({ resultAlias, direction: "ASC" });
  };

  if (columns.length === 0) {
    return (
      <div className="text-center py-12 text-ink-tertiary font-bold text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
        Go to Columns step and select columns before defining sort order.
      </div>
    );
  }

  return (
    <div className="space-y-6 font-body">
      <div>
        <h3 className="text-xl font-bold font-heading text-ink-primary mb-2">Default Sort Order</h3>
        <p className="text-sm text-ink-secondary font-bold">
          Define the default sort order for the report results.
        </p>
      </div>

      {/* Add sort dropdown */}
      {sortableColumns.length > 0 && (
        <div className="flex items-center gap-3">
          <select
            className="sketch-select flex-1 font-bold"
            value=""
            onChange={(e) => {
              if (e.target.value) handleAdd(e.target.value);
              e.target.value = "";
            }}
          >
            <option value="">+ Add sort column...</option>
            {sortableColumns.map((c, idx) => (
              <option key={`${c.resultAlias}_${idx}`} value={c.resultAlias}>
                {c.resultAlias} — {c.displayLabel}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Sort list */}
      {defaultSort.length > 0 ? (
        <div className="space-y-3">
          {defaultSort.map((sort, idx) => {
            const col = columns.find((c) => c.resultAlias === sort.resultAlias);
            return (
              <div
                key={idx}
                className="flex items-center justify-between px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md"
              >
                <div className="flex items-center gap-4">
                  <span className="text-md font-bold text-ink-tertiary">{idx + 1}.</span>
                  <span className="font-mono text-md font-bold text-ink-primary">{sort.resultAlias}</span>
                  <span className="text-ink-secondary text-sm font-bold">— {col?.displayLabel}</span>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    value={sort.direction}
                    onChange={() => {}}
                    className="sketch-select px-3 py-1 text-sm font-bold"
                  >
                    <option value="ASC">ASC</option>
                    <option value="DESC">DESC</option>
                  </select>
                  <button
                    onClick={() => removeSort(idx)}
                    className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-md font-bold text-ink-tertiary py-8 text-center border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
          No sort order defined. Results will use the database default order.
        </p>
      )}
    </div>
  );
}
