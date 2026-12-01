import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "@/lib/api";
import { toast } from "@/stores/useToastStore";
import { PageHeader } from "@/components/ui/PageHeader";
import { SketchCard } from "@/components/ui/SketchCard";

interface Template {
  templateId: number;
  reportId: number;
  reportName: string;
  reportCode: string;
  templateName: string;
  description: string | null;
  compatibilityStatus: string;
  createdAt: string;
}

export default function TemplateLibraryPage() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  useEffect(() => {
    loadTemplates();
  }, [page]);

  async function loadTemplates() {
    setLoading(true);
    try {
      const res = await api.get("/api/reports/templates", {
        params: { page, pageSize },
      });
      const data = res.data as { templates: Template[]; total: number };
      setTemplates(data.templates);
      setTotal(data.total);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load templates";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(templateId: number) {
    if (!confirm("Delete this template?")) return;
    try {
      await api.delete(`/api/reports/templates/${templateId}`);
      toast.success("Template deleted");
      loadTemplates();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete";
      toast.error(msg);
    }
  }

  async function handleDuplicate(templateId: number) {
    try {
      await api.post(`/api/reports/templates/${templateId}/duplicate`);
      toast.success("Template duplicated");
      loadTemplates();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to duplicate";
      toast.error(msg);
    }
  }

  const compatBadge = (status: string) => {
    switch (status) {
      case "COMPATIBLE":
        return <span className="text-xs px-2 py-0.5 rounded-md bg-status-success-bg border-2 border-[rgba(46,139,87,0.25)] text-status-success font-body">Compatible</span>;
      case "NEEDS_REVIEW":
        return <span className="text-xs px-2 py-0.5 rounded-md bg-status-warning-bg border-2 border-[rgba(204,132,0,0.25)] text-status-warning font-body">Needs Review</span>;
      case "INVALID":
        return <span className="text-xs px-2 py-0.5 rounded-md bg-status-error-bg border-2 border-[rgba(192,57,43,0.25)] text-status-error font-body">Invalid</span>;
      default:
        return <span className="text-xs px-2 py-0.5 rounded-md bg-surface-raised border-2 border-sketch-border-divider text-ink-tertiary font-body">Unknown</span>;
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-4 font-body">
      <PageHeader
        title="My Templates"
        subtitle="Saved report configurations that can be re-run instantly"
        actions={
          <button
            onClick={() => navigate("/reports")}
            className="btn btn-secondary"
          >
            Back to Reports
          </button>
        }
      />

      {loading ? (
        <div className="text-center py-12 text-md text-ink-tertiary">Loading templates...</div>
      ) : templates.length === 0 ? (
        <div className="text-center py-12 text-md text-ink-tertiary border-2 border-sketch-border-dashed rounded-lg bg-surface-paper">
          No templates saved yet. Open a report and click "Save Template" to create one.
        </div>
      ) : (
        <div className="space-y-3">
          {templates.map((t) => (
            <SketchCard
              key={t.templateId}
              padding="sm"
              className="flex items-center justify-between"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold font-heading text-ink-primary truncate">
                    {t.templateName}
                  </span>
                  {compatBadge(t.compatibilityStatus)}
                </div>
                <div className="text-sm text-ink-tertiary mt-1">
                  <span className="font-bold text-ink-secondary">{t.reportName}</span>
                  {t.description && <span> — {t.description}</span>}
                  <span className="ml-3 px-2 py-0.5 bg-surface-raised rounded text-xs border border-sketch-border-divider">
                    {new Date(t.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2 ml-4">
                <button
                  onClick={() => navigate(`/reports/${t.reportId}/run?template=${t.templateId}`)}
                  className="btn btn-success btn-sm"
                >
                  Run
                </button>
                <button
                  onClick={() => handleDuplicate(t.templateId)}
                  className="btn btn-sketch btn-sm"
                >
                  Duplicate
                </button>
                <button
                  onClick={() => handleDelete(t.templateId)}
                  className="btn btn-danger btn-sm"
                >
                  Delete
                </button>
              </div>
            </SketchCard>
          ))}
        </div>
      )}

      {total > pageSize && (
        <div className="flex items-center justify-center gap-3 pt-6">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="page-box"
          >
            &larr;
          </button>
          <span className="text-sm text-ink-secondary font-bold">
            Page {page} of {Math.ceil(total / pageSize)}
          </span>
          <button
            onClick={() => setPage((p) => p + 1)}
            disabled={page * pageSize >= total}
            className="page-box"
          >
            &rarr;
          </button>
        </div>
      )}
    </div>
  );
}
