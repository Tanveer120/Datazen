/**
 * Review Step — Preview generated SQL, review metadata, save/publish
 */

import { useState } from "react";
import { useVisualBuilderStore } from "@/stores/useVisualBuilderStore";
import { Eye, Play, Save, Send, Loader2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { api } from "@/lib/api";
import { useNavigate } from "react-router-dom";
import { toast } from "@/stores/useToastStore";

export default function ReviewStep() {
  const {
    reportId,
    sources,
    joins,
    columns,
    filterFields,
    parameters,
    defaultSort,
    previewSql,
    previewError,
    previewLoading,
    previewRows,
    previewColumns,
    previewRunLoading,
    isDirty,
    saveLoading,
    publishLoading,
    versionId,
    preview,
    previewRun,
    save,
    publish,
  } = useVisualBuilderStore();

  const navigate = useNavigate();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createLoading, setCreateLoading] = useState(false);

  const handlePublishClick = async () => {
    try {
      await publish();
      navigate("/reports");
    } catch {
      // Error already handled and toasted by store
    }
  };

  const handleSaveClick = () => {
    if (!reportId) {
      setShowCreateModal(true);
    } else {
      save();
    }
  };

  const handleCreateAndSave = async () => {
    if (!createName.trim() || !createCode.trim()) {
      toast.error("Name and Code are required");
      return;
    }
    setCreateLoading(true);
    try {
      // 1. Create Report
      const res = await api.post("/api/reports", {
        reportName: createName,
        reportCode: createCode,
        reportMode: "VISUAL",
      });
      const newReportId = res.data.reportId;
      
      // 2. Load the report into the store
      await useVisualBuilderStore.getState().loadReport(newReportId);
      
      // 3. Save the visual definition draft
      await useVisualBuilderStore.getState().save();
      
      setShowCreateModal(false);
      // Update the URL without reloading the page so it matches the new ID
      navigate(`/reports/${newReportId}/build-visual`, { replace: true });
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to create report");
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <div className="space-y-8 font-body">
      <h3 className="text-xl font-bold font-heading text-ink-primary">Review & Publish</h3>

      {/* Summary */}
      <div className="grid grid-cols-3 gap-4">
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{sources.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Data Sources</div>
        </div>
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{columns.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Columns</div>
        </div>
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{joins.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Joins</div>
        </div>
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{filterFields.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Filters</div>
        </div>
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{parameters.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Parameters</div>
        </div>
        <div className="px-4 py-3 bg-surface-raised border-2 border-sketch-border-divider rounded-md text-center">
          <div className="text-3xl font-heading font-bold text-ink-primary">{defaultSort.length}</div>
          <div className="text-xs text-ink-secondary font-bold uppercase tracking-wider mt-1">Sort Rules</div>
        </div>
      </div>

      {/* Preview SQL */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-md font-bold text-ink-primary">Generated SQL Preview</h4>
          <div className="flex gap-3">
            <button
              onClick={preview}
              disabled={previewLoading}
              className="btn btn-sketch btn-sm"
            >
              {previewLoading ? <Loader2 size={16} className="animate-spin mr-1" /> : <Eye size={16} className="mr-1" />}
              Show SQL
            </button>
            <button
              onClick={previewRun}
              disabled={previewRunLoading || columns.length === 0}
              className="btn btn-primary btn-sm"
            >
              {previewRunLoading ? <Loader2 size={16} className="animate-spin mr-1" /> : <Play size={16} className="mr-1" />}
              Run Preview
            </button>
          </div>
        </div>

        {previewError && (
          <div className="px-4 py-3 bg-status-error-bg border-2 border-[rgba(192,57,43,0.3)] rounded-md text-sm font-bold text-status-error mb-3">
            {previewError}
          </div>
        )}

        {previewSql ? (
          <pre className="px-4 py-3 bg-ink-bg border-2 border-ink-dark rounded-md text-sm font-mono overflow-auto max-h-64 text-ink-primary whitespace-pre-wrap">
            {previewSql}
          </pre>
        ) : (
          <div className="px-4 py-8 bg-surface-paper border-2 border-sketch-border-dashed rounded-md text-sm font-bold text-ink-tertiary text-center">
            Click "Show SQL" or "Run Preview" to see results.
          </div>
        )}
      </div>

      {/* Preview Results Table */}
      {previewColumns.length > 0 && (
        <div>
          <h4 className="text-md font-bold text-ink-primary mb-3">
            Preview Results
            <span className="text-ink-tertiary font-normal ml-2">({previewRows.length} rows)</span>
          </h4>
          <div className="border-2 border-sketch-border-divider rounded-md overflow-auto max-h-80 bg-surface-paper">
            <table className="sketch-table w-full">
              <thead>
                <tr className="bg-surface-raised border-b-2 border-sketch-border-divider sticky top-0 z-10">
                  {previewColumns.map((col, cIdx) => (
                    <th key={`${col.name}_${cIdx}`} className="px-3 py-2 text-left font-bold whitespace-nowrap">
                      {col.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rIdx) => (
                  <tr key={rIdx} className="border-b-2 border-sketch-border-light last:border-0 hover:bg-surface-hover">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 font-mono text-sm whitespace-nowrap">
                        {cell === null ? <span className="text-ink-tertiary font-bold">NULL</span> : String(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between pt-6 border-t-2 border-sketch-border-divider">
        <div className="text-sm font-bold text-ink-tertiary">
          {versionId ? `Draft version: v${versionId}` : "No draft saved yet"}
          {isDirty && <span className="ml-3 px-2 py-0.5 bg-status-warning-bg border-2 border-[rgba(204,132,0,0.3)] text-status-warning rounded-md text-xs">&bull; Unsaved changes</span>}
        </div>
        <div className="flex gap-3">
          <button
            onClick={handleSaveClick}
            disabled={saveLoading || columns.length === 0}
            className="btn btn-secondary"
          >
            {saveLoading ? <Loader2 size={16} className="animate-spin mr-2" /> : <Save size={16} className="mr-2" />}
            Save Draft
          </button>
          <button
            onClick={handlePublishClick}
            disabled={publishLoading || !versionId || columns.length === 0}
            className="btn btn-success"
          >
            {publishLoading ? <Loader2 size={16} className="animate-spin mr-2" /> : <Send size={16} className="mr-2" />}
            Publish
          </button>
        </div>
      </div>

      <Modal open={showCreateModal} onClose={() => setShowCreateModal(false)} title="Create Report">
        <div className="space-y-4">
          <p className="text-sm text-ink-secondary">
            You started building a report without creating one first. Please provide a name and code to save your draft.
          </p>
          <div>
            <label className="block text-sm font-bold text-ink-primary mb-1">Report Name</label>
            <input
              type="text"
              autoFocus
              className="sketch-input w-full px-3 py-2"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder="e.g. Monthly Sales"
            />
          </div>
          <div>
            <label className="block text-sm font-bold text-ink-primary mb-1">Report Code</label>
            <input
              type="text"
              className="sketch-input w-full px-3 py-2 font-mono text-sm uppercase"
              value={createCode}
              onChange={(e) => setCreateCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))}
              placeholder="e.g. MTH_SALES"
            />
          </div>
          <div className="flex justify-end gap-3 mt-6 pt-4 border-t-2 border-sketch-border-divider">
            <button onClick={() => setShowCreateModal(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button onClick={handleCreateAndSave} disabled={createLoading} className="btn btn-primary">
              {createLoading ? <Loader2 size={16} className="animate-spin mr-2" /> : null}
              Create & Save Draft
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
