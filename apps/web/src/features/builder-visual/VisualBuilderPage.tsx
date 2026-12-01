/**
 * Visual Builder Page — 6-step wizard for building reports visually
 *
 * Steps: Source → Columns → Filters → Parameters → Sorting → Review
 */

import { useEffect } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useVisualBuilderStore, type BuilderStep } from "@/stores/useVisualBuilderStore";
import SourceStep from "./SourceStep";
import ColumnsStep from "./ColumnsStep";
import FiltersStep from "./FiltersStep";
import ParametersStep from "./ParametersStep";
import SortingStep from "./SortingStep";
import ReviewStep from "./ReviewStep";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";

const STEP_LABELS: Record<BuilderStep, string> = {
  source: "Source",
  columns: "Columns",
  filters: "Filters",
  parameters: "Parameters",
  sorting: "Sorting",
  review: "Review",
};

const STEP_COMPONENTS: Record<BuilderStep, React.ComponentType> = {
  source: SourceStep,
  columns: ColumnsStep,
  filters: FiltersStep,
  parameters: ParametersStep,
  sorting: SortingStep,
  review: ReviewStep,
};

export default function VisualBuilderPage() {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();

  const {
    reportName,
    reportCode,
    activeStep,
    steps,
    isDirty,
    sources,
    columns,
    setStep,
    nextStep,
    prevStep,
    loadReport,
    reset,
  } = useVisualBuilderStore();

  useEffect(() => {
    if (reportId && reportId !== "new") {
      loadReport(Number(reportId)).catch(() => {});
    } else {
      reset();
    }
    return () => {
      reset();
    };
  }, [reportId, loadReport, reset]);

  const currentIdx = steps.indexOf(activeStep);
  const isFirst = currentIdx === 0;
  const isLast = currentIdx === steps.length - 1;
  const canProceed = activeStep === "source" ? sources.length > 0 : activeStep === "columns" ? columns.length > 0 : true;

  const StepComponent = STEP_COMPONENTS[activeStep];

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col bg-canvas p-4 gap-4 overflow-hidden font-body">
      {/* Header Panel */}
      <div className="bg-surface-paper border-2 border-sketch-border-divider px-6 py-4 rounded-xl flex items-center justify-between shrink-0 shadow-card z-10">
        <div className="flex items-center gap-4">
          <Link
            to="/reports"
            className="p-2 text-ink-secondary hover:text-ink-primary hover:bg-surface-hover rounded-md transition-colors border-2 border-transparent hover:border-sketch-border-light"
          >
            <ArrowLeft size={20} strokeWidth={2} />
          </Link>
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-heading font-bold text-ink-primary sketch-underline pb-1">
                {reportName || "Visual Builder"}
              </h1>
              {isDirty && (
                <span className="badge badge-warning text-xs">Unsaved</span>
              )}
            </div>
            <span className="text-sm text-ink-tertiary font-mono">{reportCode}</span>
          </div>
        </div>
        <button
          onClick={() => navigate("/reports")}
          className="btn btn-secondary btn-sm"
        >
          Exit Builder
        </button>
      </div>

      <div className="flex-1 flex gap-4 min-h-0">
        {/* Sidebar Steps Panel */}
        <div className="bg-surface-paper border-2 border-sketch-border-divider w-64 rounded-xl flex flex-col p-5 shrink-0 overflow-y-auto shadow-card">
          <h2 className="section-heading mb-6 ml-2 text-ink-secondary">Workflow Steps</h2>
          <div className="space-y-2 relative">
            {steps.map((step, idx) => {
              const isActive = activeStep === step;
              const isPast = idx < currentIdx;

              return (
                <button
                  key={step}
                  onClick={() => setStep(step)}
                  className={`w-full flex items-center gap-4 px-4 py-3 rounded-md transition-all duration-200 text-md font-bold font-body border-2 ${
                    isActive
                      ? "bg-ink-bg text-ink-dark border-ink-dark shadow-sm"
                      : isPast
                        ? "text-status-success border-transparent hover:bg-surface-hover hover:border-sketch-border-light"
                        : "text-ink-secondary border-transparent hover:text-ink-primary hover:bg-surface-hover hover:border-sketch-border-light"
                  }`}
                >
                  <div className={`shrink-0 flex items-center justify-center w-7 h-7 rounded-full border-2 text-sm font-bold font-heading ${
                    isActive ? "border-ink-dark bg-transparent text-ink-dark" :
                    isPast ? "border-transparent bg-status-success text-white" :
                    "border-sketch-border-divider bg-transparent text-ink-tertiary"
                  }`}>
                    {isPast ? <Check size={16} strokeWidth={3} /> : idx + 1}
                  </div>
                  {STEP_LABELS[step]}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 flex flex-col bg-surface-paper border-2 border-sketch-border-divider rounded-xl overflow-hidden relative shadow-card">
          {/* Step content scroll area */}
          <div className="flex-1 overflow-auto p-10 bg-canvas !min-h-0">
            <div className="max-w-4xl mx-auto animate-fade-in">
              <StepComponent />
            </div>
          </div>

          {/* Footer Navigation */}
          <div className="bg-surface-raised border-t-2 border-sketch-border-divider p-5 flex items-center justify-between shrink-0">
            <button
              onClick={prevStep}
              disabled={isFirst}
              className="btn btn-sketch px-6 py-2"
            >
              <ArrowLeft size={16} className="mr-2" /> Previous Step
            </button>
            {!isLast ? (
              <button
                onClick={nextStep}
                disabled={!canProceed}
                className="btn-run"
              >
                Next Step <ArrowRight size={18} className="ml-2" />
              </button>
            ) : (
              <div className="text-md font-bold text-ink-secondary px-6 py-2 border-2 border-sketch-border-dashed rounded-md bg-surface-paper font-heading tracking-wider">
                Final Step
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
