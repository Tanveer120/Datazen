/**
 * Columns Step — Pick columns from joined tables and configure metadata
 */

import { useQuery } from "@tanstack/react-query";
import { useVisualBuilderStore, type ColumnSelection } from "@/stores/useVisualBuilderStore";
import { Plus, Trash2, GripVertical } from "lucide-react";
import { useState } from "react";

const DATA_TYPES = ["TEXT", "NUMBER", "DATE", "CLOB"] as const;

export default function ColumnsStep() {
  const { sources, columns, addColumn, removeColumn, updateColumn, fetchSourceColumns } =
    useVisualBuilderStore();
  const [selectedSource, setSelectedSource] = useState(sources[0]?.alias ?? "");
  const [selectedColumn, setSelectedColumn] = useState("");

  const primarySource = sources[0];
  const currentSource = sources.find((s) => s.alias === selectedSource) || primarySource;

  const [bulkLoading, setBulkLoading] = useState(false);

  // Fetch columns for the selected source
  const { data: sourceColumns, isLoading: colsLoading } = useQuery({
    queryKey: ["sourceColumns", currentSource?.sourceId],
    queryFn: async () => {
      if (!currentSource) return [];
      return fetchSourceColumns(currentSource.sourceId);
    },
    enabled: !!currentSource,
  });

  // Extract redundant join columns (right side of join conditions)
  // Maps "alias.columnName" -> "leftAlias.leftColumnName"
  const redundantJoinCols = new Map<string, string>();
  const { joins } = useVisualBuilderStore();
  joins.forEach((j) => {
    j.on.forEach((c) => {
      if (c.right && c.left) {
        redundantJoinCols.set(c.right, c.left);
      }
    });
  });

  // Available columns = not already selected for this source
  const availableCols = (sourceColumns ?? []).filter(
    (sc) => !columns.some((c) => c.sourceAlias === selectedSource && c.columnName === sc.columnName)
  );

  const getUniqueResultAlias = (baseAlias: string, existingCols: ColumnSelection[]) => {
    let finalAlias = baseAlias;
    let i = 1;
    while (existingCols.some((c) => c.resultAlias.toLowerCase() === finalAlias.toLowerCase())) {
      finalAlias = `${baseAlias}${i}`;
      i++;
    }
    return finalAlias;
  };

  const handleAddColumn = () => {
    const col = sourceColumns?.find((c) => c.columnName === selectedColumn);
    if (!col || !selectedSource) return;
    const resultAlias = getUniqueResultAlias(col.columnName, columns);
    addColumn({
      sourceAlias: selectedSource,
      columnName: col.columnName,
      resultAlias,
      displayLabel: col.columnName.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      dataxDataType: col.dataxDataType,
      isSelectable: true,
      isDefaultOutput: true,
      isSortable: col.dataxDataType !== "CLOB",
      isSensitive: col.isSensitive === "Y",
      displayOrder: columns.length + 1,
    });
    setSelectedColumn("");
  };

  const selectAllCurrent = () => {
    if (!sourceColumns || !selectedSource) return;
    const currentCols = [...columns];
    sourceColumns.forEach((col) => {
      const colRef = `${selectedSource}.${col.columnName}`;
      // Skip redundant join key column if the parent join column is already selected or from primary source
      const isRedundantJoinKey = redundantJoinCols.has(colRef);
      const alreadySelected = currentCols.some(
        (c) => c.sourceAlias === selectedSource && c.columnName === col.columnName
      );
      if (!alreadySelected && !isRedundantJoinKey) {
        const resultAlias = getUniqueResultAlias(col.columnName, currentCols);
        const newCol = {
          sourceAlias: selectedSource,
          columnName: col.columnName,
          resultAlias,
          displayLabel: col.columnName.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          dataxDataType: col.dataxDataType,
          isSelectable: true,
          isDefaultOutput: true,
          isSortable: col.dataxDataType !== "CLOB",
          isSensitive: col.isSensitive === "Y",
          displayOrder: currentCols.length + 1,
        };
        currentCols.push(newCol);
        addColumn(newCol);
      }
    });
  };

  const selectAllAll = async () => {
    setBulkLoading(true);
    try {
      const currentCols = [...columns];
      for (const src of sources) {
        const cols = await fetchSourceColumns(src.sourceId);
        cols.forEach((col) => {
          const colRef = `${src.alias}.${col.columnName}`;
          // Skip redundant join key column from secondary joined tables
          const isRedundantJoinKey = redundantJoinCols.has(colRef);
          const alreadySelected = currentCols.some(
            (c) => c.sourceAlias === src.alias && c.columnName === col.columnName
          );
          if (!alreadySelected && !isRedundantJoinKey) {
            const resultAlias = getUniqueResultAlias(col.columnName, currentCols);
            const newCol = {
              sourceAlias: src.alias,
              columnName: col.columnName,
              resultAlias,
              displayLabel: col.columnName.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
              dataxDataType: col.dataxDataType,
              isSelectable: true,
              isDefaultOutput: true,
              isSortable: col.dataxDataType !== "CLOB",
              isSensitive: col.isSensitive === "Y",
              displayOrder: currentCols.length + 1,
            };
            currentCols.push(newCol);
            addColumn(newCol);
          }
        });
      }
    } finally {
      setBulkLoading(false);
    }
  };

  if (sources.length === 0) {
    return (
      <div className="text-center py-12 text-ink-tertiary font-bold text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
        Go back to Source step and select at least one data source.
      </div>
    );
  }

  return (
    <div className="space-y-6 font-body">
      <h3 className="text-xl font-bold font-heading text-ink-primary">Select Output Columns</h3>

      {/* Add column row */}
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={selectedSource}
          onChange={(e) => setSelectedSource(e.target.value)}
          className="sketch-select w-64 font-bold"
        >
          {sources.map((s) => (
            <option key={s.alias} value={s.alias}>
              {s.alias} — {s.oracleName}
            </option>
          ))}
        </select>
        <select
          value={selectedColumn}
          onChange={(e) => setSelectedColumn(e.target.value)}
          className="sketch-select flex-1 min-w-[200px] font-bold"
        >
          <option value="">{colsLoading ? "Loading columns..." : "Select column..."}</option>
          {availableCols.map((c) => {
            const colRef = `${selectedSource}.${c.columnName}`;
            const isRedundant = redundantJoinCols.has(colRef);
            return (
              <option key={c.columnName} value={c.columnName}>
                {c.columnName} ({c.oracleDataType}){isRedundant ? ` [Join Key with ${redundantJoinCols.get(colRef)}]` : ""}
              </option>
            );
          })}
        </select>
        <button
          onClick={handleAddColumn}
          disabled={!selectedColumn}
          className="btn btn-primary whitespace-nowrap"
        >
          <Plus size={16} className="mr-1" /> Add
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={selectAllCurrent}
          disabled={colsLoading || availableCols.length === 0}
          className="btn btn-secondary btn-sm font-bold"
        >
          Select All Columns from "{selectedSource}"
        </button>
        <button
          onClick={selectAllAll}
          disabled={bulkLoading || sources.length === 0}
          className="btn btn-secondary btn-sm font-bold"
        >
          {bulkLoading ? "Selecting..." : "Select All Columns from All Tables"}
        </button>
      </div>

      {/* Selected columns table */}
      {columns.length > 0 ? (
        <div className="border-2 border-sketch-border-divider rounded-md overflow-hidden bg-surface-paper">
          <table className="sketch-table w-full">
            <thead>
              <tr className="bg-surface-raised border-b-2 border-sketch-border-divider">
                <th className="px-3 py-3 text-left font-bold w-10"></th>
                <th className="px-3 py-3 text-left font-bold">Source</th>
                <th className="px-3 py-3 text-left font-bold">Column</th>
                <th className="px-3 py-3 text-left font-bold">Alias</th>
                <th className="px-3 py-3 text-left font-bold">Label</th>
                <th className="px-3 py-3 text-left font-bold">Type</th>
                <th className="px-3 py-3 text-center font-bold">Output</th>
                <th className="px-3 py-3 text-center font-bold">Sort</th>
                <th className="px-3 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {columns.map((col, idx) => (
                <tr
                  key={idx}
                  className="border-b-2 border-sketch-border-light last:border-0 hover:bg-surface-hover"
                >
                  <td className="px-3 py-2 text-ink-tertiary cursor-grab">
                    <GripVertical size={16} />
                  </td>
                  <td className="px-3 py-2 font-mono text-sm font-bold text-ink-secondary">{col.sourceAlias}</td>
                  <td className="px-3 py-2 font-mono text-sm font-bold text-ink-secondary">{col.columnName}</td>
                  <td className="px-3 py-2">
                    <input
                      value={col.resultAlias}
                      onChange={(e) => updateColumn(idx, { resultAlias: e.target.value })}
                      className="sketch-input w-full font-mono text-sm py-1"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={col.displayLabel}
                      onChange={(e) => updateColumn(idx, { displayLabel: e.target.value })}
                      className="sketch-input w-full text-sm py-1 font-bold"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={col.dataxDataType}
                      onChange={(e) =>
                        updateColumn(idx, { dataxDataType: e.target.value as ColumnSelection["dataxDataType"] })
                      }
                      className="sketch-select text-sm py-1 px-2 font-bold"
                    >
                      {DATA_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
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
                    <button
                      onClick={() => removeColumn(idx)}
                      className="p-1 text-ink-tertiary hover:text-status-error transition-colors"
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
          No columns selected. Add columns from the picker above.
        </p>
      )}
    </div>
  );
}
