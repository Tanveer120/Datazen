interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  trend?: { value: string; positive: boolean };
  accentColor?: string;
}

export function StatCard({ icon, label, value, trend, accentColor = "text-accent" }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="flex items-center gap-2 mb-2">
        <div className={`p-2 rounded-md bg-surface-raised border-2 border-sketch-border-light ${accentColor}`}>
          {icon}
        </div>
        <span className="stat-label">{label}</span>
      </div>
      <div className="stat-value">{value}</div>
      {trend && (
        <div
          className={`text-sm mt-1 font-body font-bold ${
            trend.positive ? "text-status-success" : "text-status-error"
          }`}
        >
          {trend.positive ? "↑" : "↓"} {trend.value}
        </div>
      )}
    </div>
  );
}
