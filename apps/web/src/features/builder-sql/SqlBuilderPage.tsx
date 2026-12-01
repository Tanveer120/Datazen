import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useBuilderStore } from "@/stores/useBuilderStore";
import { toast } from "@/stores/useToastStore";
import SQLEditor from "@/components/sql/SQLEditor";
import ColumnMetaTable from "@/components/sql/ColumnMetaTable";
import FilterFieldTable from "@/components/sql/FilterFieldTable";
import ParameterTable from "@/components/sql/ParameterTable";
import WarningsPanel from "@/components/sql/WarningsPanel";
import TestPanel from "@/components/sql/TestPanel";
import { Save, Play, ArrowLeft, Loader2, Send } from "lucide-react";
import { Modal } from "@/components/ui/Modal";

const TABS = [
  { key: "columns" as const, label: "Columns" },
  { key: "filters" as const, label: "Filters" },
  { key: "parameters" as const, label: "Parameters" },
  { key: "test" as const, label: "Test" },
];

export default function SqlBuilderPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();

  const sql = useBuilderStore((s) => s.sql);
  const filterMode = useBuilderStore((s) => s.filterMode);
  const activeTab = useBuilderStore((s) => s.activeTab);
  const isDirty = useBuilderStore((s) => s.isDirty);
  const reportName = useBuilderStore((s) => s.reportName);
  const reportCode = useBuilderStore((s) => s.reportCode);
  const describeLoading = useBuilderStore((s) => s.describeLoading);
  const saveLoading = useBuilderStore((s) => s.saveLoading);
  const columns = useBuilderStore((s) => s.columns);
  const versionId = useBuilderStore((s) => s.versionId);
  const versionStatus = useBuilderStore((s) => s.versionStatus);
  const setSql = useBuilderStore((s) => s.setSql);
  const setFilterMode = useBuilderStore((s) => s.setFilterMode);
  const setActiveTab = useBuilderStore((s) => s.setActiveTab);
  const loadReport = useBuilderStore((s) => s.loadReport);
  const createDraft = useBuilderStore((s) => s.createDraft);
  const runDescribe = useBuilderStore((s) => s.runDescribe);
  const saveDraft = useBuilderStore((s) => s.saveDraft);

  useEffect(() => {
    if (reportId && reportId !== "new") loadReport(Number(reportId)).catch(() => {});
  }, [reportId, loadReport]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createLoading, setCreateLoading] = useState(false);

  const handleCreateDraftClick = () => {
    if (!versionId && reportId === "new") {
      setShowCreateModal(true);
    } else {
      createDraft();
    }
  };

  const handleCreateAndSave = async () => {
    if (!createName.trim() || !createCode.trim()) {
      toast.error("Name and Code are required");
      return;
    }
    setCreateLoading(true);
    try {
      const { api } = await import("@/lib/api");
      const res = await api.post("/api/reports", {
        reportName: createName,
        reportCode: createCode,
        reportMode: "SQL",
      });
      const newReportId = res.data.reportId;
      
      await useBuilderStore.getState().loadReport(newReportId);
      await useBuilderStore.getState().saveDraft();
      
      setShowCreateModal(false);
      navigate(`/reports/${newReportId}/build-sql`, { replace: true });
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Failed to create report");
    } finally {
      setCreateLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      await saveDraft();
      toast.success("Draft saved successfully");
    } catch {
      toast.error("Failed to save draft");
    }
  };

  const handlePublish = async () => {
    if (!versionId) return;
    try {
      const { api } = await import("@/lib/api");
      const currentStatus = (await api.get(`/api/reports/versions/${versionId}`)).data.version?.status;

      if (currentStatus === "DRAFT") {
        await api.post(`/api/reports/versions/${versionId}/transition`, { targetStatus: "TESTING" });
      }
      await api.post(`/api/reports/versions/${versionId}/transition`, { targetStatus: "PUBLISHED" });
      toast.success("Report published!");
      setTimeout(() => navigate("/reports"), 1500);
    } catch {
      toast.error("Failed to publish report");
    }
  };

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-surface-paper font-body">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-surface-raised border-b-2 border-sketch-border-divider shrink-0 shadow-card">
        <div className="flex items-center gap-4">
          <Link
            to="/reports"
            className="p-1.5 text-ink-secondary hover:text-ink-primary hover:bg-surface-hover rounded-md transition-colors"
          >
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-xl font-bold font-heading text-ink-primary leading-tight">{reportName || "SQL Builder"}</h1>
            <span className="text-xs font-mono font-bold text-ink-tertiary">{reportCode}</span>
          </div>
          {isDirty && (
            <span className="px-2 py-0.5 text-xs font-bold bg-status-warning-bg border-2 border-[rgba(204,132,0,0.3)] text-status-warning rounded-md ml-2">Unsaved</span>
          )}
        </div>
        <div className="flex items-center gap-3">
          <select
            value={filterMode}
            onChange={(e) => setFilterMode(e.target.value as "WRAP" | "PLACEHOLDER")}
            className="sketch-select font-bold"
          >
            <option value="WRAP">WRAP (Recommended)</option>
            <option value="PLACEHOLDER">PLACEHOLDER</option>
          </select>
          <button
            onClick={runDescribe}
            disabled={describeLoading || !sql.trim() || versionStatus !== "DRAFT"}
            className="btn btn-primary"
            title={versionStatus !== "DRAFT" ? "Create a draft to describe SQL" : ""}
          >
            {describeLoading ? <Loader2 size={16} className="animate-spin mr-1" /> : <Play size={16} className="mr-1" />}
            Describe
          </button>
          
          {versionStatus === "DRAFT" ? (
            <button
              onClick={handleSave}
              disabled={saveLoading || !isDirty}
              className="btn btn-secondary"
            >
              {saveLoading ? <Loader2 size={16} className="animate-spin mr-1" /> : <Save size={16} className="mr-1" />}
              Save Draft
            </button>
          ) : (
            <button
              onClick={handleCreateDraftClick}
              className="btn btn-secondary"
            >
              <Save size={16} className="mr-1" />
              Create Draft
            </button>
          )}

          <button
            onClick={handlePublish}
            disabled={!versionId || columns.length === 0}
            className="btn btn-success"
          >
            <Send size={16} className="mr-1" />
            Publish
          </button>
        </div>
      </div>

      {/* Main body: split layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left panel: SQL editor + warnings */}
        <div className="flex flex-col w-[55%] border-r-2 border-sketch-border-divider">
          <div className="flex-1 overflow-hidden p-4">
            <SQLEditor
              value={sql}
              onChange={setSql}
              height="calc(100vh - 190px)"
              onInsertFilters={() => {}}
            />
          </div>
          <div className="shrink-0 border-t-2 border-sketch-border-divider max-h-[200px] overflow-auto">
            <WarningsPanel />
          </div>
        </div>

        {/* Right panel: tabs for columns / filters / params / test */}
        <div className="flex flex-col flex-1 overflow-hidden">
          <div className="flex border-b-2 border-sketch-border-divider bg-surface-raised shrink-0">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`px-6 py-3 text-sm font-bold font-heading transition-colors border-b-2 ${
                  activeTab === tab.key
                    ? "border-ink-dark text-ink-primary"
                    : "border-transparent text-ink-secondary hover:text-ink-primary hover:bg-surface-hover"
                }`}
              >
                {tab.label}
                {tab.key === "columns" && columns.length > 0 && (
                  <span className="ml-2 px-1.5 py-0 text-xs font-mono font-bold bg-surface-paper border border-sketch-border-light rounded-md">
                    {columns.length}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-auto p-4 bg-surface-paper">
            {activeTab === "columns" && <ColumnMetaTable />}
            {activeTab === "filters" && <FilterFieldTable />}
            {activeTab === "parameters" && <ParameterTable />}
            {activeTab === "test" && <TestPanel />}
          </div>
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
