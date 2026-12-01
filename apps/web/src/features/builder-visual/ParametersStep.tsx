/**
 * Parameters Step — Define report parameters
 */

import { useVisualBuilderStore, type VisualParameter } from "@/stores/useVisualBuilderStore";
import { Plus, Trash2 } from "lucide-react";

const DATA_TYPES = ["TEXT", "NUMBER", "DATE", "CLOB"] as const;
const UI_CONTROLS = ["TEXT", "NUMBER", "DATE", "SELECT"] as const;

export default function ParametersStep() {
  const { columns, parameters, addParameter, updateParameter, removeParameter } = useVisualBuilderStore();

  const handleAddCustom = () => {
    addParameter({
      paramName: `P_PARAM_${parameters.length + 1}`,
      displayLabel: `Parameter ${parameters.length + 1}`,
      dataxDataType: "TEXT",
      isRequired: true,
      defaultValue: "",
      uiControl: "TEXT",
      isSensitive: false,
      isMultiValue: false,
      displayOrder: parameters.length + 1,
    });
  };

  const handleAddFromColumn = (sourceAlias: string, columnName: string) => {
    const col = columns.find((c) => c.sourceAlias === sourceAlias && c.columnName === columnName);
    if (!col) return;

    // e.g. CUSTOMER_ID -> P_CUSTOMER_ID
    const formattedName = `P_${col.columnName.toUpperCase()}`;
    
    addParameter({
      paramName: formattedName,
      displayLabel: col.displayLabel,
      dataxDataType: col.dataxDataType,
      isRequired: true,
      defaultValue: "",
      uiControl: col.dataxDataType === "CLOB" ? "TEXT" : col.dataxDataType,
      isSensitive: col.isSensitive,
      isMultiValue: false,
      displayOrder: parameters.length + 1,
    });
  };

  return (
    <div className="space-y-6 font-body">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xl font-bold font-heading text-ink-primary mb-2">Parameters</h3>
          <p className="text-sm text-ink-secondary font-bold">
            Parameters are inputs that users must provide before running the report.
          </p>
        </div>
        <div className="flex gap-2">
          {columns.length > 0 && (
            <select
              className="sketch-select font-bold text-sm py-1 px-3"
              value=""
              onChange={(e) => {
                if (e.target.value === "custom") {
                  handleAddCustom();
                } else {
                  const [alias, ...colParts] = e.target.value.split("|");
                  if (alias) handleAddFromColumn(alias, colParts.join("|"));
                }
              }}
            >
              <option value="">+ Add parameter...</option>
              <option value="custom">Custom Parameter (Manual)</option>
              <optgroup label="Select from columns">
                {columns.map((c) => (
                  <option key={`${c.sourceAlias}|${c.columnName}`} value={`${c.sourceAlias}|${c.columnName}`}>
                    {c.sourceAlias}.{c.columnName} — {c.displayLabel}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
          {columns.length === 0 && (
            <button onClick={handleAddCustom} className="btn btn-sketch btn-sm">
              <Plus size={14} className="mr-1" /> Add Parameter
            </button>
          )}
        </div>
      </div>

      {parameters.length > 0 ? (
        <div className="border-2 border-sketch-border-divider rounded-md overflow-hidden bg-surface-paper">
          <table className="sketch-table w-full">
            <thead>
              <tr className="bg-surface-raised border-b-2 border-sketch-border-divider">
                <th className="px-3 py-3 text-left font-bold">Name</th>
                <th className="px-3 py-3 text-left font-bold">Label</th>
                <th className="px-3 py-3 text-left font-bold">Type</th>
                <th className="px-3 py-3 text-left font-bold">UI</th>
                <th className="px-3 py-3 text-center font-bold">Req</th>
                <th className="px-3 py-3 text-center font-bold">Multi</th>
                <th className="px-3 py-3 text-center font-bold">Sensitive</th>
                <th className="px-3 py-3 w-10"></th>
              </tr>
            </thead>
            <tbody>
              {parameters.map((p, idx) => (
                <tr
                  key={idx}
                  className="border-b-2 border-sketch-border-light last:border-0 hover:bg-surface-hover"
                >
                  <td className="px-3 py-2">
                    <input
                      value={p.paramName}
                      onChange={(e) => updateParameter(idx, { paramName: e.target.value })}
                      className="sketch-input w-full font-mono text-sm py-1"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <input
                      value={p.displayLabel}
                      onChange={(e) => updateParameter(idx, { displayLabel: e.target.value })}
                      className="sketch-input w-full text-sm py-1 font-bold"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={p.dataxDataType}
                      onChange={(e) => updateParameter(idx, { dataxDataType: e.target.value as VisualParameter["dataxDataType"] })}
                      className="sketch-select text-sm py-1 px-2 font-bold"
                    >
                      {DATA_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      value={p.uiControl}
                      onChange={(e) => updateParameter(idx, { uiControl: e.target.value as VisualParameter["uiControl"] })}
                      className="sketch-select text-sm py-1 px-2 font-bold"
                    >
                      {UI_CONTROLS.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input type="checkbox" checked={p.isRequired} onChange={(e) => updateParameter(idx, { isRequired: e.target.checked })} className="sketch-checkbox" />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input type="checkbox" checked={p.isMultiValue} onChange={(e) => updateParameter(idx, { isMultiValue: e.target.checked })} className="sketch-checkbox" />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <input type="checkbox" checked={p.isSensitive} onChange={(e) => updateParameter(idx, { isSensitive: e.target.checked })} className="sketch-checkbox" />
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      onClick={() => removeParameter(idx)}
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
          No parameters defined. Users will run the report without any required inputs.
        </p>
      )}
    </div>
  );
}
