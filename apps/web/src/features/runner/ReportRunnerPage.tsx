import { useEffect, useState } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useRunnerStore } from "@/stores/useRunnerStore";
import { api } from "@/lib/api";
import ParametersPanel from "@/components/runner/ParametersPanel";
import FilterBuilder from "@/components/runner/FilterBuilder";
import ColumnSelector from "@/components/runner/ColumnSelector";
import SortBuilder from "@/components/runner/SortBuilder";
import DataTable from "@/components/runner/DataTable";
import Pagination from "@/components/runner/Pagination";
import LargeInputDialog from "@/components/runner/LargeInputDialog";
import ExportButton from "@/components/runner/ExportButton";
import SaveTemplateDialog from "@/components/runner/SaveTemplateDialog";
import CompatibilityBanner from "@/components/runner/CompatibilityBanner";

interface CompatibilityIssue {
  rule: string;
  severity: "INFO" | "WARNING" | "ERROR";
  message: string;
}

interface CompatibilityResult {
  status: "COMPATIBLE" | "NEEDS_REVIEW" | "INVALID";
  issues: CompatibilityIssue[];
  repairedTemplate: {
    parameters: Record<string, unknown> | null;
    filterTree: unknown;
    sorts: unknown;
    selectedColumns: string[] | null;
  };
}

interface TemplateData {
  template: {
    templateId: number;
    templateName: string;
    parameters: Record<string, unknown> | null;
    filterTree: unknown;
    sorts: Array<{ alias: string; direction: "ASC" | "DESC" }> | null;
    selectedColumns: string[] | null;
  };
  compatibility: CompatibilityResult | null;
}

export default function ReportRunnerPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    definition,
    result,
    loading,
    executing,
    elapsedMs,
    largeInputs,
    loadDefinition,
    execute,
    cancel,
    setParameter,
    setFilterTree,
    setSorts,
    setLargeInput,
    reset,
    parameters,
    filterTree,
    sorts,
    selectedColumns,
  } = useRunnerStore();
  const [showFilters, setShowFilters] = useState(false);
  const [largeInputField, setLargeInputField] = useState<{
    fieldKey: string;
    dataType: "TEXT" | "NUMBER" | "DATE";
  } | null>(null);
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [compatibility, setCompatibility] = useState<CompatibilityResult | null>(null);
  const [templateLoaded, setTemplateLoaded] = useState(false);
  const [templateSaved, setTemplateSaved] = useState(false);

  // Check if user has configured the page extensively
  const defaultCols = definition?.columns.filter((c) => c.isDefaultOutput).map((c) => c.resultAlias) ?? [];
  const selectedColsDiff = JSON.stringify([...selectedColumns].sort()) !== JSON.stringify([...defaultCols].sort());

  const hasFilterConditions = filterTree !== null && (
    (filterTree.type === "group" && filterTree.children.length > 0) ||
    (filterTree.type === "condition")
  );

  const hasSorts = sorts && sorts.length > 0;

  let paramsDiff = false;
  if (definition) {
    for (const p of definition.parameters) {
      const val = parameters[p.paramName];
      const defaultVal = p.defaultValue || "";
      if (val !== undefined && val !== null && String(val) !== String(defaultVal)) {
        paramsDiff = true;
        break;
      }
    }
  }

  const isConfiguredExtensively = selectedColsDiff || hasFilterConditions || hasSorts || paramsDiff;

  // Prompt before leaving the page
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isConfiguredExtensively && !templateSaved) {
        e.preventDefault();
        e.returnValue = "You have customized this report. Are you sure you want to leave without saving it as a template?";
        return e.returnValue;
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isConfiguredExtensively, templateSaved]);

  // Load template if template= param is present
  useEffect(() => {
    const templateId = searchParams.get("template");
    if (templateId && reportId && !templateLoaded) {
      loadTemplate(parseInt(templateId));
    }
  }, [searchParams, reportId, templateLoaded]);

  async function loadTemplate(templateId: number) {
    try {
      const res = await api.get(`/api/reports/templates/${templateId}`);
      const data = res.data as TemplateData;

      // Apply template state
      if (data.template.parameters) {
        for (const [k, v] of Object.entries(data.template.parameters)) {
          setParameter(k, v);
        }
      }
      if (data.template.filterTree) {
        setFilterTree(data.template.filterTree as Parameters<typeof setFilterTree>[0]);
      }
      if (data.template.sorts) {
        setSorts(data.template.sorts);
      }
      if (data.template.selectedColumns) {
        // Override the default columns with template's selection
        useRunnerStore.setState({ selectedColumns: data.template.selectedColumns });
      }

      if (data.compatibility && data.compatibility.status !== "COMPATIBLE") {
        setCompatibility(data.compatibility);
      }

      setTemplateLoaded(true);

      // Clean up the URL param
      const next = new URLSearchParams(searchParams);
      next.delete("template");
      setSearchParams(next, { replace: true });
    } catch (err: unknown) {
      console.error("Failed to load template:", err);
      setTemplateLoaded(true); // Don't block the page
    }
  }

  useEffect(() => {
    if (reportId) {
      loadDefinition(parseInt(reportId));
    }
    return () => reset();
  }, [reportId, loadDefinition, reset]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-surface-paper m-4 rounded-xl border-2 border-sketch-border-light shadow-card">
        <div className="text-center space-y-2">
          <div className="text-md text-ink-secondary font-body">Loading report definition...</div>
        </div>
      </div>
    );
  }

  if (!definition && !loading) {
    return (
      <div className="flex items-center justify-center h-full bg-surface-paper m-4 rounded-xl border-2 border-sketch-border-light shadow-card">
        <div className="text-center space-y-2">
          <div className="text-md font-bold text-status-error font-body">Failed to load report definition</div>
          <button
            onClick={() => navigate("/reports")}
            className="text-sm font-bold text-ink-dark hover:underline font-body"
          >
            Back to Reports
          </button>
        </div>
      </div>
    );
  }

  if (!definition) return null;

  const hasFilters = definition.filterFields.length > 0;
  const hasSortableColumns = definition.columns.some((c) => c.isSortable);
  const hasLargeInput = definition.filterFields.some((f) => f.isLargeInputEnabled);

  return (
    <div className="h-full flex flex-col bg-surface-paper m-4 rounded-xl border-2 border-sketch-border-light shadow-card overflow-hidden">
      {/* Header */}
      <header className="px-6 py-4 border-b-2 border-sketch-border-divider bg-surface-raised">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold font-heading text-ink-primary sketch-underline pb-1">{definition.reportName}</h1>
              <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-surface-paper text-ink-secondary border-2 border-sketch-border-divider font-body">
                v{definition.versionNumber}
              </span>
            </div>
            {definition.description && (
              <p className="text-sm text-ink-tertiary mt-2 font-body">{definition.description}</p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowSaveTemplate(true)}
              className="btn btn-secondary"
              title="Save current settings as template"
            >
              Save Template
            </button>
            {(hasFilters || hasSortableColumns) && (
              <button
                onClick={() => setShowFilters(!showFilters)}
                className={`btn ${showFilters ? 'btn-primary' : 'btn-sketch'}`}
              >
                {showFilters ? "Hide Filters" : "Filters & Sort"}
              </button>
            )}
            {executing ? (
              <div className="flex items-center gap-3 bg-surface-paper px-3 py-1.5 border-2 border-sketch-border-divider rounded-md">
                <span className="text-sm text-ink-secondary font-mono font-bold">
                  {(elapsedMs / 1000).toFixed(1)}s
                </span>
                <button
                  onClick={() => cancel()}
                  className="btn btn-danger btn-sm"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                onClick={() => execute()}
                className="btn-run"
                disabled={executing}
              >
                Run Report
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Compatibility banner */}
      {compatibility && compatibility.status !== "COMPATIBLE" && (
        <div className="px-6 py-0 border-b-2 border-sketch-border-divider bg-surface-paper">
          <CompatibilityBanner
            status={compatibility.status}
            issues={compatibility.issues}
            onDismiss={() => setCompatibility(null)}
          />
        </div>
      )}

      {/* Parameters */}
      <div className="px-6 py-4 border-b-2 border-sketch-border-divider bg-surface-paper">
        <ParametersPanel />
      </div>

      {/* Filters / Sort / Columns panel */}
      {showFilters && (hasFilters || hasSortableColumns) && (
        <div className="px-6 py-4 border-b-2 border-sketch-border-divider bg-surface-raised space-y-4">
          <FilterBuilder
            onLargeInput={hasLargeInput ? (fieldKey, dataType) => setLargeInputField({ fieldKey, dataType }) : undefined}
          />
          {hasSortableColumns && <SortBuilder />}
          <ColumnSelector />
        </div>
      )}

      {/* Large input badge */}
      {Object.keys(largeInputs).length > 0 && (
        <div className="px-6 py-3 border-b-2 border-sketch-border-divider bg-accent-bg">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold text-ink-secondary font-body">Large inputs:</span>
            {Object.entries(largeInputs).map(([fk, vals]) => (
              <span
                key={fk}
                className="sketch-tag"
              >
                {fk}: {vals.length.toLocaleString()} values
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      <div className="flex-1 overflow-hidden flex flex-col px-6 py-4 gap-4 bg-surface-paper">
        {result ? (
          <>
            <div className="flex items-center justify-between bg-surface-raised px-4 py-2 border-2 border-sketch-border-divider rounded-md">
              <span className="text-sm font-bold text-ink-secondary font-body">
                {result.rowCount} row{result.rowCount !== 1 ? "s" : ""} in {result.elapsedMs}ms
                {result.totalCount > result.rowCount && (
                  <span className="ml-2 text-ink-tertiary">
                    (of {result.totalCount.toLocaleString()} total)
                  </span>
                )}
                {result.isTruncated && (
                  <span className="ml-2 text-status-warning">Results truncated</span>
                )}
              </span>
              <ExportButton reportId={parseInt(reportId ?? "0")} />
            </div>
            <div className="flex-1 overflow-auto border-2 border-sketch-border-light rounded-md">
              <DataTable result={result} />
            </div>
            <Pagination />
          </>
        ) : !executing ? (
          <div className="flex-1 flex items-center justify-center text-ink-tertiary text-md font-body">
            Set parameters and click <strong className="mx-1 text-ink-primary">Run Report</strong> to see results
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-ink-secondary text-md font-body">
            Executing query... ({(elapsedMs / 1000).toFixed(1)}s)
          </div>
        )}
      </div>

      {/* Save Template Suggestion Banner */}
      {isConfiguredExtensively && !templateSaved && (
        <div className="mx-6 my-2 p-3 bg-accent-bg border-2 border-sketch-border-divider rounded-xl flex items-center justify-between font-body shadow-card">
          <div className="flex items-center gap-2">
            <span className="text-xl">💡</span>
            <span className="text-xs font-bold text-ink-primary">
              You've customized this report! Save your parameters and columns as a template to reload them instantly next time.
            </span>
          </div>
          <button
            onClick={() => setShowSaveTemplate(true)}
            className="btn btn-secondary btn-sm"
          >
            Save Template
          </button>
        </div>
      )}

      {/* Save Template Dialog */}
      {showSaveTemplate && reportId && (
        <SaveTemplateDialog
          reportId={parseInt(reportId)}
          onClose={() => setShowSaveTemplate(false)}
          onSaved={() => {
            setTemplateSaved(true);
          }}
        />
      )}

      {/* Large Input Dialog */}
      {largeInputField && (
        <LargeInputDialog
          fieldKey={largeInputField.fieldKey}
          dataType={largeInputField.dataType}
          maxValues={50000}
          onConfirm={(values) => {
            setLargeInput(largeInputField.fieldKey, values);
            setLargeInputField(null);
          }}
          onCancel={() => setLargeInputField(null)}
        />
      )}
    </div>
  );
}
