import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { SketchCard } from "@/components/ui/SketchCard";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { Plus, Play, Wrench, LayoutTemplate, FileText } from "lucide-react";
import { useAuthStore } from "@/stores/useAuthStore";

interface ReportRow {
  reportId: number;
  reportName: string;
  reportCode: string;
  description: string | null;
  categoryName: string | null;
  ownerUsername: string | null;
  currentVersionNumber: number | null;
  currentVersionStatus: string | null;
  currentReportMode: string | null;
  isArchived: boolean;
}

interface PagedResult {
  reports: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
}

export default function ReportsPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createCode, setCreateCode] = useState("");
  const [createMode, setCreateMode] = useState<"VISUAL" | "SQL">("VISUAL");
  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  const canCreate = user?.permissions.includes("report.create") ?? false;

  const { data, isLoading } = useQuery<PagedResult>({
    queryKey: ["reports", search, page, canCreate],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search) params.set("search", search);
      // Non-builders only see published reports; server also enforces this
      if (!canCreate) params.set("publishedOnly", "true");
      const res = await api.get(`/api/reports?${params}`);
      return res.data as PagedResult;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/reports", {
        reportName: createName,
        reportCode: createCode,
        reportMode: createMode,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      setShowCreate(false);
      setCreateName("");
      setCreateCode("");
    },
  });

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in">
      <PageHeader
        title="Reports"
        subtitle={canCreate ? "Manage and build your data reports" : "Published reports available to run"}
        actions={
          canCreate && (
            <button onClick={() => setShowCreate(true)} className="btn btn-primary">
              <Plus size={16} />
              New Report
            </button>
          )
        }
      />

      <SketchCard padding="none" className="overflow-hidden">
        <div className="p-4 border-b-2 border-sketch-border-divider">
          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            placeholder="Search reports by name or code..."
            className="max-w-md"
          />
        </div>

        {isLoading ? (
          <div className="p-6">
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-12 w-full" />
              ))}
            </div>
          </div>
        ) : (!data?.reports || data.reports.length === 0) ? (
          <EmptyState
            icon={<FileText size={48} className="text-ink-tertiary opacity-50" />}
            title="No reports found"
            description={search ? "Try adjusting your search terms." : canCreate ? "Get started by creating your first report." : "No published reports are available yet."}
            action={
              !search && canCreate && (
                <button onClick={() => setShowCreate(true)} className="btn btn-primary">
                  <Plus size={16} />
                  New Report
                </button>
              )
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="sketch-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Code</th>
                  <th>Category</th>
                  <th>Owner</th>
                  <th>Version</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.reports.map((r) => (
                  <tr key={r.reportId}>
                    <td className="font-bold text-ink-primary font-heading">{r.reportName}</td>
                    <td className="font-mono text-xs text-ink-secondary">{r.reportCode}</td>
                    <td className="text-ink-secondary">{r.categoryName ?? "—"}</td>
                    <td className="text-ink-secondary">{r.ownerUsername ?? "—"}</td>
                    <td className="text-ink-secondary">
                      {r.currentVersionNumber ? `v${r.currentVersionNumber}` : "—"}
                    </td>
                    <td>
                      {r.currentVersionStatus === "PUBLISHED" ? (
                        <Badge variant="success">PUBLISHED</Badge>
                      ) : r.currentVersionStatus === "DRAFT" ? (
                        <Badge variant="warning">DRAFT</Badge>
                      ) : (
                        <Badge variant="neutral">{r.currentVersionStatus ?? "—"}</Badge>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        {r.currentVersionStatus === "PUBLISHED" && (
                          <Link to={`/reports/${r.reportId}/run`} className="btn btn-sm btn-success">
                            <Play size={14} />
                            Run
                          </Link>
                        )}
                        {canCreate && r.currentReportMode === "SQL" && (
                          <Link to={`/reports/${r.reportId}/build-sql`} className="btn btn-sm btn-sketch">
                            <Wrench size={14} />
                            Build
                          </Link>
                        )}
                        {canCreate && r.currentReportMode === "VISUAL" && (
                          <Link
                            to={`/reports/${r.reportId}/build-visual`}
                            className="btn btn-sm btn-primary"
                          >
                            <LayoutTemplate size={14} />
                            Visual
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar */}
        {data && data.total > data.pageSize && (() => {
          const totalPages = Math.ceil(data.total / data.pageSize) || 1;
          let startPage = Math.max(1, page - 2);
          let endPage = Math.min(totalPages, startPage + 4);
          if (endPage - startPage < 4) {
            startPage = Math.max(1, endPage - 4);
          }
          const pages = [];
          for (let i = startPage; i <= endPage; i++) {
            pages.push(i);
          }

          return (
            <div className="flex items-center justify-between px-6 py-4 border-t-2 border-sketch-border-divider bg-surface-raised">
              <span className="text-sm text-ink-secondary font-body">
                Showing {((data.page - 1) * data.pageSize) + 1}–
                {Math.min(data.page * data.pageSize, data.total)} of {data.total}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-ink-tertiary mr-2">
                  Page {page} of {totalPages}
                </span>
                <button
                  onClick={() => setPage(1)}
                  disabled={page <= 1}
                  className="page-box !w-auto"
                >
                  First
                </button>
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  className="page-box"
                >
                  &larr;
                </button>
                {pages.map((p) => (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`page-box ${p === page ? "active" : ""}`}
                  >
                    {p}
                  </button>
                ))}
                <button
                  onClick={() => setPage((p) => p + 1)}
                  disabled={page * data.pageSize >= data.total}
                  className="page-box"
                >
                  &rarr;
                </button>
                <button
                  onClick={() => setPage(totalPages)}
                  disabled={page * data.pageSize >= data.total}
                  className="page-box !w-auto"
                >
                  Last
                </button>
              </div>
            </div>
          );
        })()}
      </SketchCard>

      {/* Create Modal */}
      {canCreate && (
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create New Report"
        footer={
          <>
            <button onClick={() => setShowCreate(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button
              onClick={() => createMutation.mutate()}
              disabled={!createName || !createCode || createMutation.isPending}
              className="btn btn-primary"
            >
              {createMutation.isPending ? "Creating..." : "Create Report"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5 font-body">
              Report Name
            </label>
            <input
              type="text"
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              className="sketch-input w-full px-4 py-2"
              placeholder="e.g. Monthly Revenue"
              autoFocus
            />
          </div>
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5 font-body">
              Report Code
            </label>
            <input
              type="text"
              value={createCode}
              onChange={(e) => setCreateCode(e.target.value)}
              className="sketch-input w-full px-4 py-2 font-mono text-sm"
              placeholder="e.g. MTH_REV_01"
            />
          </div>
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5 font-body">
              Build Mode
            </label>
            <select
              value={createMode}
              onChange={(e) => setCreateMode(e.target.value as "VISUAL" | "SQL")}
              className="sketch-select w-full"
            >
              <option value="VISUAL">Visual Builder (No-Code)</option>
              <option value="SQL">SQL Builder (Advanced)</option>
            </select>
          </div>
        </div>
      </Modal>
      )}
    </div>
  );
}
