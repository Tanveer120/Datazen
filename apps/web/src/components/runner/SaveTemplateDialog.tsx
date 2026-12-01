import { useState } from "react";
import { api } from "@/lib/api";
import { useRunnerStore } from "@/stores/useRunnerStore";
import { toast } from "@/stores/useToastStore";
import { X } from "lucide-react";

interface SaveTemplateDialogProps {
  reportId: number;
  onClose: () => void;
  onSaved?: (templateId: number) => void;
}

export default function SaveTemplateDialog({ reportId, onClose, onSaved }: SaveTemplateDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const { parameters, filterTree, sorts, selectedColumns } = useRunnerStore();

  const handleSave = async () => {
    if (!name.trim()) {
      toast.error("Template name is required");
      return;
    }

    setSaving(true);

    try {
      const res = await api.post(`/api/reports/${reportId}/templates`, {
        templateName: name.trim(),
        description: description.trim() || undefined,
        parameters: Object.keys(parameters).length > 0 ? parameters : undefined,
        filterTree: filterTree ?? undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
        selectedColumns: selectedColumns.length > 0 ? selectedColumns : undefined,
      });

      const { templateId } = res.data as { templateId: number };
      toast.success("Template saved successfully");
      onSaved?.(templateId);
      onClose();
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      const msg =
        axiosErr.response?.data?.error?.message ??
        (err instanceof Error ? err.message : "Failed to save template");
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 font-body animate-in fade-in duration-200">
      <div className="bg-surface-paper border-2 border-sketch-border-dark rounded-md shadow-[8px_8px_0_var(--ink-dark)] w-full max-w-md mx-4 animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-sketch-border-dark bg-surface-raised">
          <h2 className="text-xl font-bold font-heading text-ink-primary">Save Template</h2>
          <button
            onClick={onClose}
            className="p-1 text-ink-secondary hover:text-ink-primary hover:bg-surface-hover rounded-md transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 space-y-4">
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-2">
              Template Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Monthly Sales Report"
              className="sketch-input w-full px-4 py-2 font-bold"
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") handleSave();
              }}
            />
          </div>

          <div>
            <label className="block text-md font-bold text-ink-secondary mb-2">
              Description
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description"
              rows={3}
              className="sketch-input w-full px-4 py-2 resize-none"
            />
          </div>

          {/* Summary of what will be saved */}
          <div className="p-4 border-2 border-sketch-border-dashed rounded-md bg-surface-raised text-sm font-mono text-ink-tertiary space-y-1">
            <h4 className="font-bold text-ink-secondary mb-2 uppercase tracking-wider text-xs">Included in Template</h4>
            <div>• Saves: {Object.keys(parameters).length} parameter(s)</div>
            {filterTree && <div>• Filters: applied</div>}
            {sorts.length > 0 && <div>• Sorts: {sorts.length} column(s)</div>}
            {selectedColumns.length > 0 && <div>• Columns: {selectedColumns.length} selected</div>}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t-2 border-sketch-border-dark bg-surface-raised">
          <button
            onClick={onClose}
            className="btn btn-secondary"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !name.trim()}
            className="btn btn-primary"
          >
            {saving ? "Saving..." : "Save Template"}
          </button>
        </div>
      </div>
    </div>
  );
}
