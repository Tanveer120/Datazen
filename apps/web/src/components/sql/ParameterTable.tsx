import { useBuilderStore, type ParameterMeta } from "@/stores/useBuilderStore";
import { Plus, X } from "lucide-react";

const DATA_TYPES: ParameterMeta["dataxDataType"][] = ["TEXT", "NUMBER", "DATE", "CLOB"];
const UI_CONTROLS: ParameterMeta["uiControl"][] = ["TEXT", "NUMBER", "DATE", "SELECT"];

export default function ParameterTable() {
  const parameters = useBuilderStore((s) => s.parameters);
  const updateParameter = useBuilderStore((s) => s.updateParameter);
  const addParameter = useBuilderStore((s) => s.addParameter);
  const removeParameter = useBuilderStore((s) => s.removeParameter);

  return (
    <div className="font-body">
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-bold text-ink-secondary">
          {parameters.length} parameter{parameters.length !== 1 ? "s" : ""}
        </span>
        <button
          onClick={addParameter}
          className="btn btn-sketch btn-sm"
        >
          <Plus size={14} className="mr-1" /> Add Parameter
        </button>
      </div>
      {parameters.length === 0 ? (
        <div className="p-8 text-center font-bold text-ink-tertiary text-md border-2 border-sketch-border-dashed rounded-md bg-surface-paper">
          No parameters. Add them manually for user inputs.
        </div>
      ) : (
        <div className="space-y-4">
          {parameters.map((p, idx) => (
            <div key={p.paramName + idx} className="p-4 bg-surface-raised rounded-md border-2 border-sketch-border-divider">
              <div className="flex items-start gap-4">
                <div className="flex-1 grid grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Bind Name</label>
                    <input
                      type="text"
                      value={p.paramName}
                      onChange={(e) => updateParameter(idx, { paramName: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Label</label>
                    <input
                      type="text"
                      value={p.displayLabel}
                      onChange={(e) => updateParameter(idx, { displayLabel: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 text-sm font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Default Value</label>
                    <input
                      type="text"
                      value={p.defaultValue}
                      onChange={(e) => updateParameter(idx, { defaultValue: e.target.value })}
                      className="sketch-input w-full px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <button
                  onClick={() => removeParameter(idx)}
                  className="p-1.5 text-ink-tertiary hover:text-status-error transition-colors mt-4"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="flex items-center gap-6 mt-4 pt-4 border-t-2 border-sketch-border-light">
                <div>
                  <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">Type</label>
                  <select
                    value={p.dataxDataType}
                    onChange={(e) => updateParameter(idx, { dataxDataType: e.target.value as ParameterMeta["dataxDataType"] })}
                    className="sketch-select px-3 py-1 text-sm font-bold"
                  >
                    {DATA_TYPES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-ink-tertiary mb-1 font-mono uppercase tracking-wider">UI Control</label>
                  <select
                    value={p.uiControl}
                    onChange={(e) => updateParameter(idx, { uiControl: e.target.value as ParameterMeta["uiControl"] })}
                    className="sketch-select px-3 py-1 text-sm font-bold"
                  >
                    {UI_CONTROLS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    checked={p.isRequired}
                    onChange={(e) => updateParameter(idx, { isRequired: e.target.checked })}
                    className="sketch-checkbox"
                    id={`req-${idx}`}
                  />
                  <label htmlFor={`req-${idx}`} className="text-sm font-bold text-ink-secondary cursor-pointer">Required</label>
                </div>
                <div className="flex items-center gap-2 mt-4">
                  <input
                    type="checkbox"
                    checked={p.isSensitive}
                    onChange={(e) => updateParameter(idx, { isSensitive: e.target.checked })}
                    className="sketch-checkbox"
                    id={`sens-${idx}`}
                  />
                  <label htmlFor={`sens-${idx}`} className="text-sm font-bold text-ink-secondary cursor-pointer">Sensitive</label>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
