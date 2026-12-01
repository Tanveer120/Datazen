import { useRunnerStore } from "@/stores/useRunnerStore";

export default function ParametersPanel() {
  const definition = useRunnerStore((s) => s.definition);
  const parameters = useRunnerStore((s) => s.parameters);
  const setParameter = useRunnerStore((s) => s.setParameter);
  const execute = useRunnerStore((s) => s.execute);
  const executing = useRunnerStore((s) => s.executing);

  if (!definition || definition.parameters.length === 0) {
    return null;
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      if (!executing) {
        execute();
      }
    }
  };

  return (
    <div className="space-y-4 font-body">
      <h3 className="text-sm font-bold text-ink-secondary uppercase tracking-wider font-mono">Parameters</h3>
      <div className="grid grid-cols-2 gap-4">
        {definition.parameters.map((p) => (
          <div key={p.paramName} className={p.isMultiValue ? "col-span-2" : ""}>
            <label className="block text-xs font-bold text-ink-tertiary mb-1 uppercase tracking-wider font-mono">
              {p.displayLabel}
              {p.isRequired && <span className="text-status-error ml-1">*</span>}
              {p.isMultiValue && <span className="ml-2 text-[10px] text-ink-tertiary normal-case">(comma-separated)</span>}
            </label>
            {p.isMultiValue ? (
              <textarea
                value={String(parameters[p.paramName] ?? "")}
                onChange={(e) => setParameter(p.paramName, e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={p.defaultValue || `Enter ${p.displayLabel.toLowerCase()} separated by commas...`}
                rows={3}
                className="sketch-input w-full px-3 py-2 font-mono text-sm resize-none"
              />
            ) : (
              <input
                type={p.uiControl === "NUMBER" ? "number" : p.uiControl === "DATE" ? "date" : "text"}
                value={String(parameters[p.paramName] ?? "")}
                onChange={(e) => setParameter(p.paramName, e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={p.defaultValue || `Enter ${p.displayLabel.toLowerCase()}...`}
                className="sketch-input w-full px-3 py-2 font-mono text-sm"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
