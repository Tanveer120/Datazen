import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { SketchCard } from "@/components/ui/SketchCard";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { SearchInput } from "@/components/ui/SearchInput";
import { EmptyState } from "@/components/ui/EmptyState";
import { Plus, Database, RefreshCw, PowerOff } from "lucide-react";

interface DataSource {
  sourceId: number;
  sourceName: string;
  displayName: string | null;
  oracleOwner: string;
  oracleName: string;
  objectType: string;
  isActive: boolean;
  description: string | null;
  lastIntrospectedAt: string | null;
}

interface PagedResult {
  sources: DataSource[];
  total: number;
  page: number;
  pageSize: number;
}

interface AvailableObject {
  owner: string;
  objectName: string;
  objectType: string;
}

export default function DataSourcesPage() {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showRegister, setShowRegister] = useState(false);
  const [regOwner, setRegOwner] = useState("");
  const [regName, setRegName] = useState("");
  const [regDisplayName, setRegDisplayName] = useState("");
  const [regType, setRegType] = useState<"TABLE" | "VIEW">("TABLE");
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery<PagedResult>({
    queryKey: ["dataSources", search, page],
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search) params.set("search", search);
      const res = await api.get(`/api/data-sources?${params}`);
      return res.data as PagedResult;
    },
  });

  const { data: available } = useQuery<AvailableObject[]>({
    queryKey: ["availableObjects"],
    queryFn: async () => {
      const res = await api.get("/api/data-sources/available");
      return res.data as AvailableObject[];
    },
    enabled: showRegister,
  });

  const registerMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post("/api/data-sources", {
        sourceName: regOwner.toLowerCase() + "_" + regName.toLowerCase(),
        displayName: regDisplayName || regName,
        oracleOwner: regOwner,
        oracleName: regName,
        objectType: regType,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dataSources"] });
      setShowRegister(false);
      setRegOwner("");
      setRegName("");
      setRegDisplayName("");
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (sourceId: number) => {
      await api.post(`/api/data-sources/${sourceId}/deactivate`);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dataSources"] }),
  });

  const reintrospectMutation = useMutation({
    mutationFn: async (sourceId: number) => {
      const res = await api.post(`/api/data-sources/${sourceId}/reintrospect`);
      return res.data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["dataSources"] }),
  });

  return (
    <div className="p-6 max-w-6xl mx-auto animate-fade-in font-body">
      <PageHeader
        title="Data Sources"
        subtitle="Manage Oracle tables and views available for reporting"
        actions={
          <button onClick={() => setShowRegister(true)} className="btn btn-primary">
            <Plus size={16} />
            Register Source
          </button>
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
            placeholder="Search data sources..."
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
        ) : (!data?.sources || data.sources.length === 0) ? (
          <EmptyState
            icon={<Database size={48} className="text-ink-tertiary opacity-50" />}
            title="No data sources found"
            description={search ? "Try adjusting your search terms." : "Register a new Oracle table or view to get started."}
            action={
              !search && (
                <button onClick={() => setShowRegister(true)} className="btn btn-primary">
                  <Plus size={16} />
                  Register Source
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
                  <th>Oracle Object</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th>Introspected</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.sources.map((s) => (
                  <tr key={s.sourceId}>
                    <td className="font-bold text-ink-primary font-heading">
                      {s.displayName || s.sourceName}
                    </td>
                    <td className="font-mono text-xs text-ink-secondary">
                      {s.oracleOwner}.{s.oracleName}
                    </td>
                    <td className="text-ink-secondary">{s.objectType}</td>
                    <td>
                      {s.isActive ? (
                        <Badge variant="success">Active</Badge>
                      ) : (
                        <Badge variant="error">Inactive</Badge>
                      )}
                    </td>
                    <td className="text-sm text-ink-secondary">
                      {s.lastIntrospectedAt ? new Date(s.lastIntrospectedAt).toLocaleDateString() : "—"}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => reintrospectMutation.mutate(s.sourceId)}
                          disabled={reintrospectMutation.isPending}
                          className="btn btn-sm btn-sketch"
                        >
                          <RefreshCw size={14} className={reintrospectMutation.isPending && reintrospectMutation.variables === s.sourceId ? "animate-spin" : ""} />
                          Refresh
                        </button>
                        {s.isActive && (
                          <button
                            onClick={() => deactivateMutation.mutate(s.sourceId)}
                            className="btn btn-sm btn-danger"
                          >
                            <PowerOff size={14} />
                            Deactivate
                          </button>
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
        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-between px-6 py-4 border-t-2 border-sketch-border-divider bg-surface-raised">
            <span className="text-sm text-ink-secondary">
              Showing {((data.page - 1) * data.pageSize) + 1}–
              {Math.min(data.page * data.pageSize, data.total)} of {data.total}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="page-box"
              >
                &larr;
              </button>
              <div className="page-box active">
                {page}
              </div>
              <button
                onClick={() => setPage((p) => p + 1)}
                disabled={page * data.pageSize >= data.total}
                className="page-box"
              >
                &rarr;
              </button>
            </div>
          </div>
        )}
      </SketchCard>

      {/* Register Modal */}
      <Modal
        open={showRegister}
        onClose={() => setShowRegister(false)}
        title="Register Data Source"
        footer={
          <>
            <button onClick={() => setShowRegister(false)} className="btn btn-secondary">
              Cancel
            </button>
            <button
              onClick={() => registerMutation.mutate()}
              disabled={!regOwner || !regName || registerMutation.isPending}
              className="btn btn-primary"
            >
              {registerMutation.isPending ? "Registering..." : "Register"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {available && available.length > 0 && (
            <div className="p-3 bg-surface-raised rounded-md border-2 border-sketch-border-light max-h-40 overflow-y-auto">
              <p className="text-sm text-ink-secondary font-bold mb-2 uppercase tracking-wide">
                Available Oracle Objects:
              </p>
              {available.slice(0, 20).map((o) => (
                <button
                  key={`${o.owner}.${o.objectName}`}
                  onClick={() => {
                    setRegOwner(o.owner);
                    setRegName(o.objectName);
                    setRegType(o.objectType as "TABLE" | "VIEW");
                  }}
                  className="block w-full text-left px-2 py-1.5 text-sm text-ink-primary hover:bg-surface-hover rounded font-mono transition-colors"
                >
                  {o.owner}.{o.objectName} <span className="text-ink-tertiary">({o.objectType})</span>
                </button>
              ))}
            </div>
          )}

          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5">
              Oracle Owner
            </label>
            <input
              type="text"
              value={regOwner}
              onChange={(e) => setRegOwner(e.target.value)}
              className="sketch-input w-full px-4 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5">
              Oracle Name
            </label>
            <input
              type="text"
              value={regName}
              onChange={(e) => setRegName(e.target.value)}
              className="sketch-input w-full px-4 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={regDisplayName}
              onChange={(e) => setRegDisplayName(e.target.value)}
              className="sketch-input w-full px-4 py-2 text-md"
              placeholder="Leave blank to use Oracle Name"
            />
          </div>
          <div>
            <label className="block text-md font-bold text-ink-secondary mb-1.5">
              Type
            </label>
            <select
              value={regType}
              onChange={(e) => setRegType(e.target.value as "TABLE" | "VIEW")}
              className="sketch-select w-full"
            >
              <option value="TABLE">TABLE</option>
              <option value="VIEW">VIEW</option>
            </select>
          </div>
        </div>
      </Modal>
    </div>
  );
}
