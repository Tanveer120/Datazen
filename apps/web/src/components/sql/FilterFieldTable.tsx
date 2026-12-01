import { useBuilderStore, type FilterFieldMeta } from "@/stores/useBuilderStore";
import { Plus, X } from "lucide-react";

const DATA_TYPES: FilterFieldMeta["dataxDataType"][] = ["TEXT", "NUMBER", "DATE", "CLOB"];
const ALL_OPERATORS = ["EQ", "NE", "LT", "GT", "LE", "GE", "LIKE", "IN", "NOT_IN", "IS_NULL", "IS_NOT_NULL", "BETWEEN"];

export default function FilterFieldTable() {
  const filterFields = useBuilderStore((s) => s.filterFields);
  const updateFilterField = useBuilderStore((s) => s.updateFilterField);
  const addFilterField = useBuilderStore((s) => s.addFilterField);
  const removeFilterField = useBuilderStore((s) => s.removeFilterField);

  return (
    <div className="font-body">
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-bold text-ink-secondary">
          {filterFields.length} filter field{filterFields.length !== 1 ? "s" : ""}
        </span>
        <button
          onClick={addFilterField}
          className="btn btn-sketch btn-sm"
        >
          <Plus size={14} className="mr-1" /> Add Filter
        </button>
      </div>
      {filterFields.length === 0 ? (
        <div className="p-8 text-center font-bold text-ink-tertiary text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
          No filter fields. Run Describe or add manually.
        </div>
      ) : (
        <div className="space-y-4">
          {filterFields.map((ff, idx) => (
            <div key={ff.fieldKey + idx} className="p-4 bg-surface-raised rounded-md border-2 border-sketch-border-divider">
              <div className="flex items-start gap-4">
                <div className="flex-1 grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Key</label>
                    <input
                      type="text"
                      value={ff.fieldKey}
                      onChange={(e) => updateFilterField(idx, { fieldKey: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Label</label>
                    <input
                      type="text"
                      value={ff.displayLabel}
                      onChange={(e) => updateFilterField(idx, { displayLabel: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Expression</label>
                    <input
                      type="text"
                      value={ff.expression}
                      onChange={(e) => updateFilterField(idx, { expression: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 font-mono text-sm"
                    />
                  </div>
                </div>
                <button
                  onClick={() => removeFilterField(idx)}
                  className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors mt-4"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex items-center gap-6 mt-4 pt-4 border-t-2 border-sketch-border-light">
                <div>
                  <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Type</label>
                  <select
                    value={ff.dataxDataType}
                    onChange={(e) => updateFilterField(idx, { dataxDataType: e.target.value as FilterFieldMeta["dataxDataType"] })}
                    className="sketch-select px-3 py-1 text-sm font-bold"
                  >
                    {DATA_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    checked={ff.isCaseInsensitive}
                    onChange={(e) => updateFilterField(idx, { isCaseInsensitive: e.target.checked })}
                    className="sketch-checkbox"
                    id={`ci-${idx}`}
                  />
                  <label htmlFor={`ci-${idx}`} className="text-sm font-bold text-ink-secondary cursor-pointer">Case Insensitive</label>
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-bold text-ink-tertiary mb-2 font-mono uppercase tracking-wider">Operators</label>
                  <div className="flex flex-wrap gap-2">
                    {ALL_OPERATORS.map((op) => (
                      <button
                        key={op}
                        onClick={() => {
                          const ops = ff.operators.includes(op)
                            ? ff.operators.filter((o) => o !== op)
                            : [...ff.operators, op];
                          updateFilterField(idx, { operators: ops });
                        }}
                        className={`sketch-tag font-mono text-xs cursor-pointer transition-colors ${
                          ff.operators.includes(op)
                            ? "bg-ink-dark text-white border-ink-dark"
                            : "hover:border-ink-dark"
                        }`}
                      >
                        {op}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
