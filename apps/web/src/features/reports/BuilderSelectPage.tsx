import { useNavigate } from "react-router-dom";
import { PenTool, Code, ArrowRight } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";

export default function BuilderSelectPage() {
  const navigate = useNavigate();

  return (
    <div className="p-8 max-w-4xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <PageHeader
        title="Choose Report Builder"
        subtitle="Select how you want to build your new report. You can use the intuitive visual interface or write custom SQL."
      />

      <div className="grid md:grid-cols-2 gap-6 mt-8">
        {/* Visual Builder Card */}
        <button
          onClick={() => navigate("/reports/new/build-visual")}
          className="flex flex-col text-left sketch-card group hover:-translate-y-1 hover:shadow-lg transition-all duration-200"
        >
          <div className="p-6 space-y-4 flex-1">
            <div className="w-12 h-12 rounded-lg bg-status-info/10 flex items-center justify-center text-status-info mb-4">
              <PenTool size={24} strokeWidth={2.5} />
            </div>
            <h3 className="font-heading text-xl font-bold text-ink-primary group-hover:text-status-info transition-colors">
              Visual Builder
            </h3>
            <p className="text-ink-secondary font-body">
              Build reports using a drag-and-drop interface. Perfect for quick data exploration and standard reports without writing code.
            </p>
          </div>
          <div className="px-6 py-4 border-t-2 border-sketch-border-divider flex justify-between items-center bg-surface-paper w-full rounded-b-xl">
            <span className="font-bold text-ink-dark group-hover:text-status-info transition-colors">Start Visual</span>
            <ArrowRight size={20} className="text-ink-tertiary group-hover:text-status-info transition-colors" />
          </div>
        </button>

        {/* SQL Builder Card */}
        <button
          onClick={() => navigate("/reports/new/build-sql")}
          className="flex flex-col text-left sketch-card group hover:-translate-y-1 hover:shadow-lg transition-all duration-200"
        >
          <div className="p-6 space-y-4 flex-1">
            <div className="w-12 h-12 rounded-lg bg-status-success/10 flex items-center justify-center text-status-success mb-4">
              <Code size={24} strokeWidth={2.5} />
            </div>
            <h3 className="font-heading text-xl font-bold text-ink-primary group-hover:text-status-success transition-colors">
              SQL Query Builder
            </h3>
            <p className="text-ink-secondary font-body">
              Write custom SQL queries for maximum control and flexibility. Ideal for complex data joins and advanced analytics.
            </p>
          </div>
          <div className="px-6 py-4 border-t-2 border-sketch-border-divider flex justify-between items-center bg-surface-paper w-full rounded-b-xl">
            <span className="font-bold text-ink-dark group-hover:text-status-success transition-colors">Start SQL</span>
            <ArrowRight size={20} className="text-ink-tertiary group-hover:text-status-success transition-colors" />
          </div>
        </button>
      </div>
    </div>
  );
}
