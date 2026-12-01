import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuthStore } from "@/stores/useAuthStore";
import { SketchCard } from "@/components/ui/SketchCard";
import { StatCard } from "@/components/ui/StatCard";
import { Badge } from "@/components/ui/Badge";
import { PageHeader } from "@/components/ui/PageHeader";
import {
  FileText,
  Bookmark,
  Database,
  Plus,
  Server,
  Clock,
  HardDrive,
} from "lucide-react";

interface HealthResponse {
  status: string;
  version: string;
  uptimeSec: number;
  oracle: { status: string; latencyMs: number };
  pool: { connectionsInUse: number } | null;
  memory: { rssMB: number; heapUsedMB: number };
}

export default function DashboardPage() {
  const user = useAuthStore((s) => s.user);
  const { data, isLoading, error } = useQuery<HealthResponse>({
    queryKey: ["health"],
    queryFn: async () => {
      const res = await api.get("/health");
      return res.data as HealthResponse;
    },
    refetchInterval: 30_000,
  });

  const isAdmin = user?.permissions.includes("role.manage");
  const canCreate = user?.permissions.includes("report.create");
  const canManageDS = user?.permissions.includes("datasource.manage");

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in">
      <PageHeader
        title="Dashboard"
        subtitle={`Welcome back, ${user?.displayName || user?.username}`}
      />

      {/* Quick actions */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 stagger-grid">
        <Link to="/reports" className="block">
          <SketchCard className="text-center py-6 group cursor-pointer hover:border-ink-dark">
            <div className="w-12 h-12 mx-auto mb-3 rounded-md bg-surface-raised border-2 border-sketch-border-light flex items-center justify-center text-ink-dark group-hover:scale-110 transition-transform">
              <FileText size={24} strokeWidth={2} />
            </div>
            <p className="text-md font-bold text-ink-primary font-heading">Reports</p>
          </SketchCard>
        </Link>
        <Link to="/reports/templates" className="block">
          <SketchCard className="text-center py-6 group cursor-pointer hover:border-ink-dark">
            <div className="w-12 h-12 mx-auto mb-3 rounded-md bg-surface-raised border-2 border-sketch-border-light flex items-center justify-center text-status-info group-hover:scale-110 transition-transform">
              <Bookmark size={24} strokeWidth={2} />
            </div>
            <p className="text-md font-bold text-ink-primary font-heading">Templates</p>
          </SketchCard>
        </Link>
        {canManageDS && (
          <Link to="/data-sources" className="block">
            <SketchCard className="text-center py-6 group cursor-pointer hover:border-ink-dark">
              <div className="w-12 h-12 mx-auto mb-3 rounded-md bg-surface-raised border-2 border-sketch-border-light flex items-center justify-center text-status-success group-hover:scale-110 transition-transform">
                <Database size={24} strokeWidth={2} />
              </div>
              <p className="text-md font-bold text-ink-primary font-heading">Data Sources</p>
            </SketchCard>
          </Link>
        )}
        {isAdmin && canCreate && (
          <Link to="/reports/new/build-visual" className="block">
            <SketchCard className="text-center py-6 group cursor-pointer border-sketch-border hover:border-ink-dark">
              <div className="w-12 h-12 mx-auto mb-3 rounded-md bg-ink-dark flex items-center justify-center text-text-inverse group-hover:scale-110 transition-transform shadow-md">
                <Plus size={24} strokeWidth={2} />
              </div>
              <p className="text-md font-bold text-ink-dark font-heading">New Report</p>
            </SketchCard>
          </Link>
        )}
      </div>

      {/* System status */}
      {isAdmin && isLoading && (
        <SketchCard>
          <div className="skeleton h-4 w-1/3" />
        </SketchCard>
      )}

      {isAdmin && error && (
        <SketchCard className="border-status-error">
          <p className="text-status-error font-bold font-body text-md">Cannot reach API server</p>
          <p className="text-ink-secondary text-sm mt-1 font-body">
            Ensure the API is running on port 8180
          </p>
        </SketchCard>
      )}

      {isAdmin && data && (
        <div className="space-y-4">
          <h2 className="section-heading">System Status</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 stagger-grid">
            <StatCard
              icon={<Server size={16} />}
              label="API"
              value={data.status}
              accentColor={data.status === "healthy" ? "text-status-success" : "text-status-error"}
            />
            <StatCard
              icon={<Database size={16} />}
              label="Oracle"
              value={`${data.oracle.status} (${data.oracle.latencyMs}ms)`}
              accentColor={data.oracle.status === "up" ? "text-status-success" : "text-status-error"}
            />
            <StatCard
              icon={<Clock size={16} />}
              label="Uptime"
              value={`${Math.floor(data.uptimeSec / 3600)}h ${Math.floor((data.uptimeSec % 3600) / 60)}m`}
              accentColor="text-status-info"
            />
            <StatCard
              icon={<HardDrive size={16} />}
              label="Memory"
              value={`${data.memory.rssMB}MB`}
              accentColor="text-status-warning"
            />
          </div>
        </div>
      )}

      {/* Permissions */}
      {user?.permissions && (
        <div className="mt-6">
          <h2 className="section-heading mb-3">Your Permissions</h2>
          <SketchCard>
            <div className="flex flex-wrap gap-2">
              {user.permissions.map((p) => (
                <Badge key={p} variant="neutral">{p}</Badge>
              ))}
            </div>
          </SketchCard>
        </div>
      )}
    </div>
  );
}
