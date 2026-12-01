import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { SketchCard } from "@/components/ui/SketchCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { Modal } from "@/components/ui/Modal";
import { Trash2, FolderOpen, FileSpreadsheet, AlertTriangle } from "lucide-react";
import { toast } from "@/stores/useToastStore";

interface AuditEvent {
  eventId: number;
  eventCategory: string;
  eventType: string;
  outcome: string;
  actorUserId: number | null;
  actorUsername: string | null;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  detailJson: Record<string, unknown> | null;
  requestId: string | null;
  ipAddress: string | null;
  occurredAt: string;
}

interface AuditResponse {
  events: AuditEvent[];
  total: number;
  page: number;
  pageSize: number;
}

interface AuditFolder {
  date: string;
  fileCount: number;
  totalSizeBytes: number;
}

const categoryColors: Record<string, string> = {
  REPORT_EXECUTION: "text-status-info",
  REPORT: "text-status-success",
  TEMPLATE: "text-ink-primary",
  AUTH: "text-status-warning",
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function AuditFileLink({ dateFolder, fileName }: { dateFolder: string; fileName: string }) {
  if (!fileName) return null;

  const handleDownload = async () => {
    try {
      const res = await api.get(`/api/admin/audit/files/${dateFolder}/${fileName}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Failed to download audit file");
    }
  };

  const isInput = fileName.includes("_Input");
  return (
    <button
      onClick={handleDownload}
      className="inline-flex items-center gap-1 text-xs font-bold text-ink-dark hover:text-status-info transition-colors cursor-pointer group"
      title={`Download ${fileName}`}
    >
      <FileSpreadsheet size={12} className="group-hover:scale-110 transition-transform" />
      <span className="underline decoration-dotted">{isInput ? "Input" : "Output"}</span>
    </button>
  );
}

export default function AuditLogPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [search, setSearch] = useState("");
  const [showCleanup, setShowCleanup] = useState(false);
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  const [confirmDelete, setConfirmDelete] = useState(false);

  const { data, isLoading } = useQuery<AuditResponse>({
    queryKey: ["admin-audit", page, categoryFilter, outcomeFilter, search],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (categoryFilter) params.set("category", categoryFilter);
      if (outcomeFilter) params.set("outcome", outcomeFilter);
      if (search) params.set("search", search);
      const res = await api.get(`/api/admin/audit?${params}`);
      return res.data;
    },
  });

  const { data: foldersData, isLoading: foldersLoading } = useQuery<{ folders: AuditFolder[] }>({
    queryKey: ["admin-audit-folders"],
    queryFn: async () => {
      const res = await api.get("/api/admin/audit/folders");
      return res.data;
    },
    enabled: showCleanup,
  });

  const deleteMutation = useMutation({
    mutationFn: async (dates: string[]) => {
      const res = await api.delete("/api/admin/audit/folders", { data: { dates } });
      return res.data;
    },
    onSuccess: (data) => {
      const { deleted, errors } = data as { deleted: string[]; errors: string[] };
      if (deleted.length > 0) {
        toast.success(`Deleted ${deleted.length} folder(s)`);
      }
      if (errors.length > 0) {
        toast.error(`Errors: ${errors.join(", ")}`);
      }
      setSelectedFolders(new Set());
      setConfirmDelete(false);
      queryClient.invalidateQueries({ queryKey: ["admin-audit-folders"] });
    },
    onError: () => {
      toast.error("Failed to delete audit folders");
    },
  });

  const toggleFolder = (date: string) => {
    setSelectedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  };

  const toggleAllFolders = () => {
    if (!foldersData?.folders) return;
    if (selectedFolders.size === foldersData.folders.length) {
      setSelectedFolders(new Set());
    } else {
      setSelectedFolders(new Set(foldersData.folders.map((f) => f.date)));
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto font-body">
      <PageHeader
        title="Audit Log"
        subtitle="System-wide activity and security events"
        actions={
          <button
            onClick={() => setShowCleanup(!showCleanup)}
            className={`btn ${showCleanup ? "btn-primary" : "btn-sketch"} btn-sm`}
          >
            <Trash2 size={14} /> Cleanup Files
          </button>
        }
      />

      {/* Cleanup Section */}
      {showCleanup && (
        <SketchCard className="mb-6 border-t-4 border-t-status-warning">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <FolderOpen size={20} className="text-ink-secondary" />
              <h3 className="text-lg font-heading font-bold text-ink-primary">
                Audit File Storage
              </h3>
            </div>
            {selectedFolders.size > 0 && (
              <button
                onClick={() => setConfirmDelete(true)}
                disabled={deleteMutation.isPending}
                className="btn btn-danger btn-sm"
              >
                <Trash2 size={14} />
                Delete {selectedFolders.size} folder{selectedFolders.size !== 1 ? "s" : ""}
              </button>
            )}
          </div>

          {foldersLoading ? (
            <div className="animate-pulse space-y-2">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-10 bg-surface-raised rounded-md border-2 border-sketch-border-light" />
              ))}
            </div>
          ) : !foldersData?.folders?.length ? (
            <p className="text-sm text-ink-tertiary">No audit file folders found.</p>
          ) : (
            <div className="bg-surface-paper rounded-lg border-2 border-sketch-border-divider overflow-hidden">
              <table className="sketch-table w-full text-sm">
                <thead>
                  <tr className="bg-surface-raised border-b-2 border-sketch-border-divider text-left">
                    <th className="px-4 py-2.5 w-10">
                      <input
                        type="checkbox"
                        checked={selectedFolders.size === foldersData.folders.length && foldersData.folders.length > 0}
                        onChange={toggleAllFolders}
                        className="accent-ink-dark"
                      />
                    </th>
                    <th className="px-4 py-2.5 font-bold">Date</th>
                    <th className="px-4 py-2.5 font-bold">Files</th>
                    <th className="px-4 py-2.5 font-bold">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {foldersData.folders.map((folder) => (
                    <tr
                      key={folder.date}
                      className={`border-t border-sketch-border-light hover:bg-surface-hover cursor-pointer ${
                        selectedFolders.has(folder.date) ? "bg-accent-bg" : ""
                      }`}
                      onClick={() => toggleFolder(folder.date)}
                    >
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selectedFolders.has(folder.date)}
                          onChange={() => toggleFolder(folder.date)}
                          onClick={(e) => e.stopPropagation()}
                          className="accent-ink-dark"
                        />
                      </td>
                      <td className="px-4 py-2.5 font-mono font-bold text-ink-primary">{folder.date}</td>
                      <td className="px-4 py-2.5 font-bold text-ink-secondary">{folder.fileCount}</td>
                      <td className="px-4 py-2.5 font-bold text-ink-secondary">{formatBytes(folder.totalSizeBytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SketchCard>
      )}

      {/* Delete Confirmation Modal */}
      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Confirm Deletion"
        footer={
          <>
            <button onClick={() => setConfirmDelete(false)} className="btn btn-sketch">
              Cancel
            </button>
            <button
              onClick={() => deleteMutation.mutate(Array.from(selectedFolders))}
              disabled={deleteMutation.isPending}
              className="btn btn-danger"
            >
              {deleteMutation.isPending ? "Deleting..." : `Delete ${selectedFolders.size} folder(s)`}
            </button>
          </>
        }
      >
        <div className="flex items-start gap-3">
          <AlertTriangle size={24} className="text-status-warning shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-ink-primary mb-2">
              This action cannot be undone.
            </p>
            <p className="text-sm text-ink-secondary mb-3">
              The following audit file folders and all their contents will be permanently deleted:
            </p>
            <div className="space-y-1">
              {Array.from(selectedFolders).sort().map((date) => (
                <div key={date} className="flex items-center gap-2 text-sm font-mono font-bold text-ink-primary">
                  <FolderOpen size={14} className="text-ink-tertiary" />
                  {date}
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Filters */}
      <SketchCard padding="sm" className="mb-6 flex flex-wrap gap-4 items-center">
        <input
          type="text"
          placeholder="Search username or target..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="sketch-input flex-1 min-w-[200px]"
        />
        <select
          value={categoryFilter}
          onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
          className="sketch-select w-48 font-bold"
        >
          <option value="">All categories</option>
          <option value="REPORT">Report</option>
          <option value="REPORT_EXECUTION">Execution</option>
          <option value="TEMPLATE">Template</option>
          <option value="AUTH">Auth</option>
        </select>
        <select
          value={outcomeFilter}
          onChange={(e) => { setOutcomeFilter(e.target.value); setPage(1); }}
          className="sketch-select w-48 font-bold"
        >
          <option value="">All outcomes</option>
          <option value="SUCCESS">Success</option>
          <option value="FAILURE">Failure</option>
          <option value="ERROR">Error</option>
        </select>
      </SketchCard>

      {/* Table */}
      {isLoading ? (
        <div className="bg-surface-paper rounded-xl p-6 border-2 border-sketch-border-divider">
          <div className="animate-pulse space-y-3">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-12 bg-surface-raised rounded-md border-2 border-sketch-border-light" />
            ))}
          </div>
        </div>
      ) : data?.events.length === 0 ? (
        <div className="bg-surface-paper rounded-xl p-12 border-2 border-sketch-border-dashed text-center">
          <p className="text-lg font-bold text-ink-secondary">No audit events found</p>
          <p className="text-md text-ink-tertiary mt-2">
            Events are recorded when reports are executed or versioned
          </p>
        </div>
      ) : (
        <div className="bg-surface-paper rounded-xl border-2 border-sketch-border-divider overflow-hidden shadow-card">
          <table className="sketch-table w-full text-sm">
            <thead>
              <tr className="bg-surface-raised border-b-2 border-sketch-border-divider text-left">
                <th className="px-4 py-3 font-bold">Time</th>
                <th className="px-4 py-3 font-bold">Category</th>
                <th className="px-4 py-3 font-bold">Event</th>
                <th className="px-4 py-3 font-bold">Outcome</th>
                <th className="px-4 py-3 font-bold">Actor</th>
                <th className="px-4 py-3 font-bold">Target</th>
                <th className="px-4 py-3 font-bold">Files</th>
              </tr>
            </thead>
            <tbody>
              {data?.events.map((ev) => {
                const dateFolder = (ev.detailJson?.auditDateFolder as string) ?? "";
                const inputFile = (ev.detailJson?.inputFileName as string) ?? "";
                const outputFile = (ev.detailJson?.outputFileName as string) ?? "";
                const hasFiles = inputFile || outputFile;

                return (
                  <tr
                    key={ev.eventId}
                    className="border-t-2 border-sketch-border-light hover:bg-surface-hover"
                  >
                    <td className="px-4 py-3 font-mono font-bold text-xs text-ink-tertiary whitespace-nowrap">
                      {new Date(ev.occurredAt).toLocaleString()}
                    </td>
                    <td className={`px-4 py-3 font-bold ${categoryColors[ev.eventCategory] ?? "text-ink-secondary"}`}>
                      {ev.eventCategory}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink-primary">{ev.eventType}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 text-xs font-bold rounded-md border-2 ${
                          ev.outcome === "SUCCESS"
                            ? "bg-status-success-bg border-[rgba(46,139,87,0.25)] text-status-success"
                            : ev.outcome === "FAILURE"
                            ? "bg-status-error-bg border-[rgba(192,57,43,0.25)] text-status-error"
                            : "bg-status-warning-bg border-[rgba(204,132,0,0.25)] text-status-warning"
                        }`}
                      >
                        {ev.outcome}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-sm font-bold text-ink-secondary">
                      {ev.actorUsername ?? "\u2014"}
                    </td>
                    <td className="px-4 py-3 font-bold text-ink-secondary max-w-[200px] truncate">
                      {ev.targetLabel ?? `${ev.targetType ?? ""} ${ev.targetId ?? ""}`}
                    </td>
                    <td className="px-4 py-3">
                      {hasFiles ? (
                        <div className="flex items-center gap-2">
                          {inputFile && <AuditFileLink dateFolder={dateFolder} fileName={inputFile} />}
                          {outputFile && <AuditFileLink dateFolder={dateFolder} fileName={outputFile} />}
                        </div>
                      ) : (
                        <span className="text-xs text-ink-tertiary">{"\u2014"}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {data && data.total > 25 && (
        <div className="flex justify-between items-center mt-6 text-sm font-bold text-ink-secondary">
          <p>
            Showing {(page - 1) * 25 + 1}\u2013{Math.min(page * 25, data.total)} of {data.total}
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="page-box !w-auto px-4"
            >
              Previous
            </button>
            <button
              onClick={() => setPage((p) => p + 1)}
              disabled={page * 25 >= data.total}
              className="page-box !w-auto px-4"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
