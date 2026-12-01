import { create } from "zustand";
import { api } from "@/lib/api";
import { toast } from "@/stores/useToastStore";

export interface ReportColumn {
  columnKey: string;
  resultAlias: string;
  displayLabel: string;
  dataxDataType: string;
  isSelectable: boolean;
  isDefaultOutput: boolean;
  isSortable: boolean;
}

export interface ReportFilterField {
  fieldKey: string;
  displayLabel: string;
  expression: string;
  dataxDataType: string;
  isCaseInsensitive: boolean;
  isLargeInputEnabled?: boolean;
  valueSource?: string;
  operators?: string[];
}

export interface ReportParameter {
  paramName: string;
  displayLabel: string;
  dataxDataType: string;
  isRequired: boolean;
  isMultiValue?: boolean;
  defaultValue: string;
  uiControl: string;
}

export interface ReportDefinition {
  reportId: number;
  reportName: string;
  reportCode: string;
  description: string | null;
  versionId: number;
  versionNumber: number;
  reportMode: string;
  sqlMode: string | null;
  rowLimit: number | null;
  timeoutSeconds: number | null;
  columns: ReportColumn[];
  filterFields: ReportFilterField[];
  parameters: ReportParameter[];
}

export interface ExecutionResult {
  executionId: number;
  columns: Array<{ name: string; dbType: string }>;
  rows: Record<string, unknown>[];
  rowCount: number;
  elapsedMs: number;
  isTruncated: boolean;
  totalCount: number;
  auditFiles?: {
    inputFileName: string;
    outputFileName: string;
    dateFolder: string;
  };
}

export interface SortEntry {
  alias: string;
  direction: "ASC" | "DESC";
}

interface FilterCondition {
  type: "condition";
  fieldKey: string;
  operator: string;
  value?: unknown;
  value2?: unknown;
}

interface FilterGroup {
  type: "group";
  logic: "AND" | "OR";
  children: (FilterCondition | FilterGroup)[];
}

export type FilterNode = FilterCondition | FilterGroup;

interface RunnerState {
  reportId: number | null;
  definition: ReportDefinition | null;
  parameters: Record<string, unknown>;
  filterTree: FilterNode | null;
  sorts: SortEntry[];
  selectedColumns: string[];
  result: ExecutionResult | null;
  /** Stores the audit filenames generated during the last successful run so they can be replaced if the user exports */
  lastAuditFiles: { inputFileName: string; outputFileName: string; dateFolder: string } | null;
  error: string | null;
  loading: boolean;
  executing: boolean;
  page: number;
  pageSize: number;
  /** Large input values: fieldKey → string[] */
  largeInputs: Record<string, string[]>;
  /** Current execution ID (for cancellation) */
  currentExecutionId: number | null;
  /** Elapsed time during execution (ms) */
  elapsedMs: number;

  loadDefinition: (reportId: number) => Promise<void>;
  setParameter: (key: string, value: unknown) => void;
  setFilterTree: (tree: FilterNode | null) => void;
  setSorts: (sorts: SortEntry[]) => void;
  toggleColumn: (alias: string) => void;
  selectAllColumns: () => void;
  resetColumns: () => void;
  setLargeInput: (fieldKey: string, values: string[]) => void;
  clearLargeInput: (fieldKey: string) => void;
  execute: () => Promise<void>;
  cancel: () => Promise<void>;
  setPage: (page: number) => void;
  reset: () => void;
}

export const useRunnerStore = create<RunnerState>()((set, get) => ({
  reportId: null,
  definition: null,
  parameters: {},
  filterTree: null,
  sorts: [],
  selectedColumns: [],
  result: null,
  lastAuditFiles: null,
  error: null,
  loading: false,
  executing: false,
  page: 1,
  pageSize: 50,
  largeInputs: {},
  currentExecutionId: null,
  elapsedMs: 0,

  loadDefinition: async (reportId) => {
    set({ loading: true, reportId });
    try {
      const res = await api.get(`/api/reports/${reportId}/run`);
      const def = res.data as ReportDefinition;

      const params: Record<string, unknown> = {};
      for (const p of def.parameters) {
        if (p.defaultValue) {
          params[p.paramName] = p.defaultValue;
        }
      }

      const defaultCols = def.columns
        .filter((c) => c.isDefaultOutput)
        .map((c) => c.resultAlias);

      set({ definition: def, parameters: params, selectedColumns: defaultCols, loading: false });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load report";
      toast.error(msg);
      set({ loading: false });
    }
  },

  setParameter: (key, value) =>
    set((s) => ({ parameters: { ...s.parameters, [key]: value } })),

  setFilterTree: (tree) => set({ filterTree: tree }),

  setSorts: (sorts) => set({ sorts }),

  toggleColumn: (alias) =>
    set((s) => {
      const cols = s.selectedColumns.includes(alias)
        ? s.selectedColumns.filter((c) => c !== alias)
        : [...s.selectedColumns, alias];
      return { selectedColumns: cols };
    }),

  selectAllColumns: () =>
    set((s) => {
      if (!s.definition) return {};
      return {
        selectedColumns: s.definition.columns
          .filter((c) => c.isSelectable)
          .map((c) => c.resultAlias),
      };
    }),

  resetColumns: () =>
    set((s) => {
      if (!s.definition) return {};
      return {
        selectedColumns: s.definition.columns
          .filter((c) => c.isDefaultOutput)
          .map((c) => c.resultAlias),
      };
    }),

  setLargeInput: (fieldKey, values) =>
    set((s) => ({ largeInputs: { ...s.largeInputs, [fieldKey]: values } })),

  clearLargeInput: (fieldKey) =>
    set((s) => {
      const next = { ...s.largeInputs };
      delete next[fieldKey];
      return { largeInputs: next };
    }),

  execute: async () => {
    const { reportId, parameters, page, pageSize, filterTree, sorts, selectedColumns, largeInputs } = get();
    if (!reportId) return;

    // Build filter tree with large input markers
    let effectiveFilterTree = filterTree;
    if (Object.keys(largeInputs).length > 0 && filterTree) {
      effectiveFilterTree = injectLargeInputMarkers(filterTree, largeInputs);
    }

    set({ executing: true, elapsedMs: 0 });
    const startTime = Date.now();
    const timer = setInterval(() => {
      set({ elapsedMs: Date.now() - startTime });
    }, 100);

    try {
      const res = await api.post(`/api/reports/${reportId}/execute`, {
        parameters,
        page,
        pageSize,
        filterTree: effectiveFilterTree ?? undefined,
        sorts: sorts.length > 0 ? sorts : undefined,
        selectedColumns: selectedColumns.length > 0 ? selectedColumns : undefined,
      });
      clearInterval(timer);
      const finalElapsed = Date.now() - startTime;
      const data = res.data as ExecutionResult;
      set({ 
        result: data, 
        lastAuditFiles: data.auditFiles ?? null,
        executing: false, 
        currentExecutionId: null, 
        elapsedMs: finalElapsed 
      });
      toast.success("Execution completed");
    } catch (err: unknown) {
      clearInterval(timer);
      const axiosErr = err as { response?: { data?: { error?: { message?: string } } } };
      const msg = axiosErr.response?.data?.error?.message ?? (err instanceof Error ? err.message : "Execution failed");
      toast.error(msg);
      set({ executing: false, currentExecutionId: null });
    }
  },

  cancel: async () => {
    const { reportId, currentExecutionId } = get();
    if (!reportId || !currentExecutionId) return;
    try {
      await api.post(`/api/reports/${reportId}/execute/cancel`, {
        executionId: currentExecutionId,
      });
      toast.info("Execution cancelled");
    } catch {
      toast.error("Failed to cancel execution");
    }
    set({ executing: false, currentExecutionId: null });
  },

  setPage: (page) => set({ page }),

  reset: () =>
    set({
      definition: null,
      parameters: {},
      filterTree: null,
      sorts: [],
      selectedColumns: [],
      result: null,
      lastAuditFiles: null,
      error: null,
      loading: false,
      executing: false,
      page: 1,
      largeInputs: {},
      currentExecutionId: null,
      elapsedMs: 0,
    }),
}));

/**
 * Recursively inject __LARGE_INPUT__ markers into filter tree conditions
 * where the field has large input values.
 */
function injectLargeInputMarkers(
  node: FilterNode,
  largeInputs: Record<string, string[]>
): FilterNode {
  if (node.type === "condition") {
    const vals = largeInputs[node.fieldKey];
    if (vals && vals.length > 0 && (node.operator === "IN" || node.operator === "NOT_IN")) {
      return { ...node, value: ["__LARGE_INPUT__"] };
    }
    return node;
  }
  return {
    ...node,
    children: node.children.map((c) => injectLargeInputMarkers(c, largeInputs)),
  };
}
