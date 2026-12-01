import { useRunnerStore } from "@/stores/useRunnerStore";
import { Plus, X } from "lucide-react";

export default function SortBuilder() {
  const definition = useRunnerStore((s) => s.definition);
  const sorts = useRunnerStore((s) => s.sorts);
  const setSorts = useRunnerStore((s) => s.setSorts);

  if (!definition) return null;

  const sortableColumns = definition.columns.filter((c) => c.isSortable);

  const addSort = () => {
    const firstAvailable = sortableColumns.find(
      (c) => !sorts.some((s) => s.alias === c.resultAlias)
    );
    if (firstAvailable) {
      setSorts([...sorts, { alias: firstAvailable.resultAlias, direction: "ASC" }]);
    }
  };

  const removeSort = (index: number) => {
    setSorts(sorts.filter((_, i) => i !== index));
  };

  const updateSort = (index: number, field: "alias" | "direction", value: string) => {
    setSorts(
      sorts.map((s, i) =>
        i === index ? { ...s, [field]: value } : s
      )
    );
  };

  const usedAliases = new Set(sorts.map((s) => s.alias));
  const availableColumns = sortableColumns.filter((c) => !usedAliases.has(c.resultAlias));

  return (
    <div className="space-y-4 font-body">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink-secondary uppercase tracking-wider font-mono">Sort</h3>
        {sorts.length > 0 && (
          <button
            onClick={() => setSorts([])}
            className="text-xs font-bold text-status-error hover:underline"
          >
            Clear
          </button>
        )}
      </div>

      <div className="space-y-3">
        {sorts.map((sort, idx) => (
          <div key={idx} className="flex items-center gap-3">
            <span className="text-xs font-bold text-ink-tertiary w-6 text-right font-mono">{idx + 1}.</span>
            <select
              value={sort.alias}
              onChange={(e) => updateSort(idx, "alias", e.target.value)}
              className="sketch-select flex-1 font-mono text-sm font-bold"
            >
              {sortableColumns.map((c) => (
                <option key={c.resultAlias} value={c.resultAlias}>
                  {c.displayLabel}
                </option>
              ))}
            </select>
            <select
              value={sort.direction}
              onChange={(e) => updateSort(idx, "direction", e.target.value)}
              className="sketch-select font-mono text-sm font-bold w-24"
            >
              <option value="ASC">Asc</option>
              <option value="DESC">Desc</option>
            </select>
            <button
              onClick={() => removeSort(idx)}
              className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors"
            >
              <X size={18} />
            </button>
          </div>
        ))}
      </div>

      {availableColumns.length > 0 && sorts.length < 5 && (
        <button
          onClick={addSort}
          className="text-sm font-bold text-ink-dark hover:underline flex items-center gap-1"
        >
          <Plus size={14} /> Add sort
        </button>
      )}
    </div>
  );
}
