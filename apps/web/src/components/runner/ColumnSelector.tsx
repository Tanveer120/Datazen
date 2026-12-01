import { useState } from "react";
import { useRunnerStore } from "@/stores/useRunnerStore";
import { ArrowLeftRight, ChevronRight, ChevronLeft, Search } from "lucide-react";

export default function ColumnSelector() {
  const definition = useRunnerStore((s) => s.definition);
  const selectedColumns = useRunnerStore((s) => s.selectedColumns);
  const toggleColumn = useRunnerStore((s) => s.toggleColumn);
  const selectAllColumns = useRunnerStore((s) => s.selectAllColumns);
  const resetColumns = useRunnerStore((s) => s.resetColumns);

  const [leftSearch, setLeftSearch] = useState("");
  const [rightSearch, setRightSearch] = useState("");

  if (!definition || definition.columns.length === 0) {
    return null;
  }

  const selectableColumns = definition.columns.filter((c) => c.isSelectable);
  const allSelected = selectableColumns.every((c) => selectedColumns.includes(c.resultAlias));

  // If columns <= 10, use the tag cloud layout
  if (selectableColumns.length <= 10) {
    return (
      <div className="space-y-4 font-body">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-ink-secondary uppercase tracking-wider font-mono">Columns</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={allSelected ? resetColumns : selectAllColumns}
              className="text-sm font-bold text-ink-dark hover:underline"
            >
              {allSelected ? "Reset" : "Select all"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {selectableColumns.map((col, idx) => {
            const isSelected = selectedColumns.includes(col.resultAlias);
            return (
              <button
                key={`${col.columnKey}_${col.resultAlias}_${idx}`}
                onClick={() => toggleColumn(col.resultAlias)}
                className={`sketch-tag font-mono text-sm cursor-pointer transition-colors ${
                  isSelected
                    ? "bg-ink-dark text-white border-ink-dark"
                    : "hover:border-ink-dark"
                }`}
              >
                {col.displayLabel}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // Two-box selection list layout for >10 columns
  const excluded = selectableColumns.filter((c) => !selectedColumns.includes(c.resultAlias));
  const included = selectableColumns.filter((c) => selectedColumns.includes(c.resultAlias));

  const filteredExcluded = excluded.filter(
    (c) =>
      c.displayLabel.toLowerCase().includes(leftSearch.toLowerCase()) ||
      c.resultAlias.toLowerCase().includes(leftSearch.toLowerCase())
  );

  const filteredIncluded = included.filter(
    (c) =>
      c.displayLabel.toLowerCase().includes(rightSearch.toLowerCase()) ||
      c.resultAlias.toLowerCase().includes(rightSearch.toLowerCase())
  );

  return (
    <div className="space-y-4 font-body">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink-secondary uppercase tracking-wider font-mono">Columns Selection</h3>
        <div className="flex items-center gap-3">
          <button
            onClick={selectAllColumns}
            className="btn btn-secondary btn-sm"
          >
            Select All
          </button>
          <button
            onClick={resetColumns}
            className="btn btn-sketch btn-sm"
          >
            Clear All
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-7 gap-4 items-center">
        {/* Left Box - Excluded (Available) */}
        <div className="md:col-span-3 flex flex-col h-64 border-2 border-sketch-border-divider rounded-xl bg-surface-paper overflow-hidden">
          <div className="p-3 border-b-2 border-sketch-border-divider bg-surface-raised flex items-center justify-between">
            <span className="text-xs font-bold text-ink-secondary uppercase tracking-wider font-mono">
              Available ({excluded.length})
            </span>
          </div>
          <div className="p-2 border-b-2 border-sketch-border-divider flex items-center bg-surface-paper gap-2">
            <Search size={14} className="text-ink-tertiary" />
            <input
              type="text"
              placeholder="Search available columns..."
              value={leftSearch}
              onChange={(e) => setLeftSearch(e.target.value)}
              className="w-full text-xs font-mono bg-transparent border-none outline-none focus:ring-0 p-0 text-ink-primary"
            />
          </div>
          <div className="flex-1 overflow-y-auto divide-y-2 divide-sketch-border-light">
            {filteredExcluded.length > 0 ? (
              filteredExcluded.map((col) => (
                <button
                  key={`ex_${col.resultAlias}`}
                  onClick={() => toggleColumn(col.resultAlias)}
                  className="w-full text-left px-3 py-2 text-xs font-mono hover:bg-surface-raised flex items-center justify-between group transition-colors"
                >
                  <span className="truncate text-ink-primary">{col.displayLabel}</span>
                  <ChevronRight size={14} className="text-ink-tertiary group-hover:text-ink-primary group-hover:translate-x-0.5 transition-transform" />
                </button>
              ))
            ) : (
              <div className="p-4 text-center text-xs text-ink-tertiary italic">
                {leftSearch ? "No matching columns" : "No available columns"}
              </div>
            )}
          </div>
        </div>

        {/* Middle indicator/arrows */}
        <div className="md:col-span-1 flex flex-col items-center justify-center gap-2">
          <ArrowLeftRight className="hidden md:block text-ink-tertiary" size={20} />
        </div>

        {/* Right Box - Included (Selected) */}
        <div className="md:col-span-3 flex flex-col h-64 border-2 border-sketch-border-divider rounded-xl bg-surface-paper overflow-hidden">
          <div className="p-3 border-b-2 border-sketch-border-divider bg-surface-raised flex items-center justify-between">
            <span className="text-xs font-bold text-ink-secondary uppercase tracking-wider font-mono">
              Selected ({included.length})
            </span>
          </div>
          <div className="p-2 border-b-2 border-sketch-border-divider flex items-center bg-surface-paper gap-2">
            <Search size={14} className="text-ink-tertiary" />
            <input
              type="text"
              placeholder="Search selected columns..."
              value={rightSearch}
              onChange={(e) => setRightSearch(e.target.value)}
              className="w-full text-xs font-mono bg-transparent border-none outline-none focus:ring-0 p-0 text-ink-primary"
            />
          </div>
          <div className="flex-1 overflow-y-auto divide-y-2 divide-sketch-border-light">
            {filteredIncluded.length > 0 ? (
              filteredIncluded.map((col) => (
                <button
                  key={`in_${col.resultAlias}`}
                  onClick={() => toggleColumn(col.resultAlias)}
                  className="w-full text-left px-3 py-2 text-xs font-mono hover:bg-surface-raised flex items-center justify-between group transition-colors"
                >
                  <span className="truncate font-bold text-ink-primary">{col.displayLabel}</span>
                  <ChevronLeft size={14} className="text-ink-tertiary group-hover:text-ink-primary group-hover:-translate-x-0.5 transition-transform" />
                </button>
              ))
            ) : (
              <div className="p-4 text-center text-xs text-ink-tertiary italic">
                {rightSearch ? "No matching columns" : "Please select at least one column"}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
