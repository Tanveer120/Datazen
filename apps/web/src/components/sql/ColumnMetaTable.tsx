import { useBuilderStore, type ColumnMeta } from "@/stores/useBuilderStore";

const DATA_TYPES: ColumnMeta["dataxDataType"][] = ["TEXT", "NUMBER", "DATE", "CLOB"];

export default function ColumnMetaTable() {
  const columns = useBuilderStore((s) => s.columns);
  const updateColumn = useBuilderStore((s) => s.updateColumn);

  if (columns.length === 0) {
    return (
      <div className="p-8 text-center font-bold text-ink-tertiary text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
        No columns discovered. Run Describe on your SQL first.
      </div>
    );
  }

  return (
    <div className="overflow-auto max-h-[600px] border-2 border-sketch-border-divider rounded-md bg-surface-paper shadow-card">
      <table className="sketch-table w-full text-sm">
        <thead className="sticky top-0 bg-surface-raised z-10 border-b-2 border-sketch-border-divider">
          <tr className="text-ink-primary font-bold">
            <th className="text-left px-3 py-2 w-10">#</th>
            <th className="text-left px-3 py-2">Key</th>
            <th className="text-left px-3 py-2">Label</th>
            <th className="text-left px-3 py-2">Type</th>
            <th className="text-center px-3 py-2">Select</th>
            <th className="text-center px-3 py-2">Default</th>
            <th className="text-center px-3 py-2">Sort</th>
            <th className="text-center px-3 py-2">Sensitive</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((col, idx) => (
            <tr key={col.columnKey} className="border-b-2 border-sketch-border-light hover:bg-surface-hover">
              <td className="px-3 py-2 text-ink-tertiary font-bold text-center">{col.displayOrder}</td>
              <td className="px-3 py-2 font-mono font-bold text-ink-secondary">{col.resultAlias}</td>
              <td className="px-3 py-2">
                <input
                  type="text"
                  value={col.displayLabel}
                  onChange={(e) => updateColumn(idx, { displayLabel: e.target.value })}
                  className="sketch-input w-full px-2 py-1 text-sm font-bold"
                />
              </td>
              <td className="px-3 py-2">
                <select
                  value={col.dataxDataType}
                  onChange={(e) => updateColumn(idx, { dataxDataType: e.target.value as ColumnMeta["dataxDataType"] })}
                  className="sketch-select w-full px-2 py-1 text-sm font-bold"
                >
                  {DATA_TYPES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </td>
              <td className="px-3 py-2 text-center">
                <input
                  type="checkbox"
                  checked={col.isSelectable}
                  onChange={(e) => updateColumn(idx, { isSelectable: e.target.checked })}
                  className="sketch-checkbox"
                />
              </td>
              <td className="px-3 py-2 text-center">
                <input
                  type="checkbox"
                  checked={col.isDefaultOutput}
                  onChange={(e) => updateColumn(idx, { isDefaultOutput: e.target.checked })}
                  className="sketch-checkbox"
                />
              </td>
              <td className="px-3 py-2 text-center">
                <input
                  type="checkbox"
                  checked={col.isSortable}
                  onChange={(e) => updateColumn(idx, { isSortable: e.target.checked })}
                  className="sketch-checkbox"
                />
              </td>
              <td className="px-3 py-2 text-center">
                <input
                  type="checkbox"
                  checked={col.isSensitive}
                  onChange={(e) => updateColumn(idx, { isSensitive: e.target.checked })}
                  className="sketch-checkbox"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
