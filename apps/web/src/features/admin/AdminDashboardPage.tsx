/**
 * Admin Dashboard — System overview with restart capability
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/ui/PageHeader";
import { SketchCard } from "@/components/ui/SketchCard";
import { StatCard } from "@/components/ui/StatCard";
import { RestartServerButton } from "@/components/RestartServerButton";
import {
  RefreshCw,
  Database,
  Users,
  FileText,
  Activity,
  HardDrive,
  Clock,
  ShieldAlert,
} from "lucide-react";

interface SystemStatus {
  tableCount: number;
  activeUsers: number;
  activeReports: number;
  executionsLast24h: number;
  uptimeSec: number;
  memoryMB: number;
  maintenanceMode: boolean;
}

function formatUptime(sec: number): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export default function AdminDashboardPage() {
  const queryClient = useQueryClient();

  const { data: status, isLoading } = useQuery<SystemStatus>({
    queryKey: ["admin", "status"],
    queryFn: async () => {
      const res = await api.get("/api/admin/status");
      return res.data;
    },
  });

  const toggleMaintenance = async (enable: boolean) => {
    try {
      if (enable) {
        if (!confirm("Are you sure you want to enable Maintenance Mode? This will immediately log out all non-admin users.")) return;
        await api.post("/api/admin/maintenance/enable");
      } else {
        await api.post("/api/admin/maintenance/disable");
      }
      queryClient.invalidateQueries({ queryKey: ["admin", "status"] });
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="p-6 max-w-5xl mx-auto animate-fade-in font-body">
      <PageHeader
        title="Admin Dashboard"
        subtitle="System overview and administration"
        actions={
          <button
            onClick={() => queryClient.invalidateQueries({ queryKey: ["admin", "status"] })}
            className="btn btn-sketch btn-sm"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        }
      />

      {/* Status Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-6 mb-8 stagger-grid">
        <StatCard
          icon={<Database size={24} />}
          label="Tables"
          value={isLoading ? "..." : status?.tableCount ?? 0}
          accentColor="text-ink-secondary"
        />
        <StatCard
          icon={<Users size={24} />}
          label="Active Users"
          value={isLoading ? "..." : status?.activeUsers ?? 0}
          accentColor="text-ink-secondary"
        />
        <StatCard
          icon={<FileText size={24} />}
          label="Active Reports"
          value={isLoading ? "..." : status?.activeReports ?? 0}
          accentColor="text-ink-secondary"
        />
        <StatCard
          icon={<Activity size={24} />}
          label="Executions (24h)"
          value={isLoading ? "..." : status?.executionsLast24h ?? 0}
          accentColor="text-ink-secondary"
        />
        <StatCard
          icon={<Clock size={24} />}
          label="Uptime"
          value={isLoading ? "..." : formatUptime(status?.uptimeSec ?? 0)}
          accentColor="text-ink-secondary"
        />
        <StatCard
          icon={<HardDrive size={24} />}
          label="Memory (RSS)"
          value={isLoading ? "..." : `${status?.memoryMB ?? 0} MB`}
          accentColor="text-ink-secondary"
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        {/* Maintenance Mode Section */}
        <SketchCard className={`border-l-8 ${status?.maintenanceMode ? 'border-l-status-error' : 'border-l-status-success'}`}>
          <div className="flex items-start justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert className={status?.maintenanceMode ? 'text-status-error' : 'text-ink-secondary'} size={24} />
                <h3 className="text-xl font-heading font-bold text-ink-primary">
                  Maintenance Mode
                </h3>
                {status?.maintenanceMode && (
                  <span className="bg-status-error text-white text-xs px-2 py-0.5 rounded-full font-bold ml-2">ACTIVE</span>
                )}
              </div>
              <p className="text-md text-ink-secondary max-w-2xl font-body leading-relaxed mb-4">
                When enabled, normal and report admin users will be immediately logged out and blocked from logging in. They will see a "Site is under maintenance" screen. System administrators are unaffected.
              </p>
              
              <button
                onClick={() => toggleMaintenance(!status?.maintenanceMode)}
                className={`btn px-6 py-2.5 font-bold transition-all ${
                  status?.maintenanceMode 
                    ? "bg-surface-paper border-2 border-status-success text-status-success hover:bg-status-success hover:text-white"
                    : "bg-status-error text-white hover:bg-status-error-hover"
                }`}
              >
                {status?.maintenanceMode ? "Disable Maintenance Mode" : "Enable Maintenance Mode"}
              </button>
            </div>
          </div>
        </SketchCard>

        {/* Restart Section */}
        <SketchCard className="border-t-4 border-t-status-warning">
          <div className="flex items-start justify-between gap-6">
          <div>
            <h3 className="text-xl font-heading font-bold text-ink-primary mb-2">
              Server Management & Full Restart
            </h3>
            <p className="text-md text-ink-secondary max-w-2xl font-body leading-relaxed">
              Restarting the backend API server will refresh database pools, reset memory caches, and reload the frontend application automatically once back online.
            </p>
          </div>
          <div className="shrink-0 pt-1">
            <RestartServerButton />
          </div>
        </div>
      </SketchCard>
      </div>
    </div>
  );
}
