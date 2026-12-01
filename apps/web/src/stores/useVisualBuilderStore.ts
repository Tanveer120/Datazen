/**
 * Visual Builder Store
 *
 * Zustand store for the 6-step visual report builder.
 * Steps: Source → Columns → Filters → Parameters → Sorting → Review
 */

import { create } from "zustand";
import { api } from "@/lib/api";
import { toast } from "@/stores/useToastStore";

// ---------- Types (matching backend schema) ----------

export interface SourceAlias {
  alias: string;
  sourceId: number;
  oracleOwner: string;
  oracleName: string;
  label?: string;
}

export interface JoinCondition {
  left: string;
  right: string;
}

export interface JoinSpec {
  type: "INNER" | "LEFT" | "RIGHT" | "FULL" | "EQUAL";
  sourceAlias: string;
  on: JoinCondition[];
}

export interface ColumnSelection {
  sourceAlias: string;
  columnName: string;
  resultAlias: string;
  displayLabel: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isSelectable: boolean;
  isDefaultOutput: boolean;
  isSortable: boolean;
  isSensitive: boolean;
  displayOrder: number;
  formatMask?: string;
}

export interface FilterField {
  sourceAlias: string;
  columnName: string;
  fieldKey: string;
  displayLabel: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isCaseInsensitive: boolean;
  operators: string[];
  displayOrder: number;
}

export interface VisualParameter {
  paramName: string;
  displayLabel: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isRequired: boolean;
  defaultValue?: string;
  uiControl: "TEXT" | "NUMBER" | "DATE" | "SELECT";
  isSensitive: boolean;
  isMultiValue: boolean;
  displayOrder: number;
}

export interface DefaultSort {
  resultAlias: string;
  direction: "ASC" | "DESC";
}

export interface DataSourceColumn {
  columnName: string;
  ordinalPosition: number;
  oracleDataType: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isNullable: string;
  isSensitive: string;
}

export type BuilderStep = "source" | "columns" | "filters" | "parameters" | "sorting" | "review";

// ---------- State ----------

interface VisualBuilderState {
  reportId: number | null;
  versionId: number | null;
  reportName: string;
  reportCode: string;
  isDirty: boolean;
  saveLoading: boolean;
  publishLoading: boolean;
  previewLoading: boolean;
  previewSql: string;
  previewError: string;
  previewRows: unknown[][];
  previewColumns: Array<{ name: string; dbType: string }>;
  previewRunLoading: boolean;

  activeStep: BuilderStep;
  steps: BuilderStep[];

  // Data
  sources: SourceAlias[];
  joins: JoinSpec[];
  columns: ColumnSelection[];
  filterFields: FilterField[];
  parameters: VisualParameter[];
  defaultSort: DefaultSort[];

  // Data source column cache (sourceId → columns)
  sourceColumnsCache: Map<number, DataSourceColumn[]>;

  // Actions
  setStep: (step: BuilderStep) => void;
  nextStep: () => void;
  prevStep: () => void;
  setIsDirty: (v: boolean) => void;

  // Source actions
  addSource: (source: SourceAlias) => void;
  removeSource: (alias: string) => void;
  addJoin: (join: JoinSpec) => void;
  removeJoin: (idx: number) => void;

  // Column actions
  addColumn: (col: ColumnSelection) => void;
  removeColumn: (idx: number) => void;
  updateColumn: (idx: number, patch: Partial<ColumnSelection>) => void;

  // Filter actions
  addFilterField: (field: FilterField) => void;
  updateFilterField: (idx: number, patch: Partial<FilterField>) => void;
  removeFilterField: (idx: number) => void;

  // Parameter actions
  addParameter: (param: VisualParameter) => void;
  updateParameter: (idx: number, patch: Partial<VisualParameter>) => void;
  removeParameter: (idx: number) => void;

  // Sort actions
  addSort: (sort: DefaultSort) => void;
  removeSort: (idx: number) => void;

  // API actions
  loadReport: (reportId: number) => Promise<void>;
  fetchSourceColumns: (sourceId: number) => Promise<DataSourceColumn[]>;
  preview: () => Promise<void>;
  previewRun: () => Promise<void>;
  save: () => Promise<void>;
  publish: () => Promise<void>;
  reset: () => void;
}

const STEP_ORDER: BuilderStep[] = ["source", "columns", "filters", "parameters", "sorting", "review"];

function buildVisualDef(state: VisualBuilderState) {
  return {
    sources: state.sources,
    joins: state.joins,
    columns: state.columns,
    filterFields: state.filterFields,
    parameters: state.parameters,
    defaultSort: state.defaultSort,
  };
}

export const useVisualBuilderStore = create<VisualBuilderState>()((set, get) => ({
  reportId: null,
  versionId: null,
  reportName: "",
  reportCode: "",
  isDirty: false,
  saveLoading: false,
  publishLoading: false,
  previewLoading: false,
  previewSql: "",
  previewError: "",
  previewRows: [],
  previewColumns: [],
  previewRunLoading: false,

  activeStep: "source",
  steps: STEP_ORDER,

  sources: [],
  joins: [],
  columns: [],
  filterFields: [],
  parameters: [],
  defaultSort: [],

  sourceColumnsCache: new Map(),

  setStep: (step) => set({ activeStep: step }),

  nextStep: () => {
    const { activeStep } = get();
    const idx = STEP_ORDER.indexOf(activeStep);
    if (idx < STEP_ORDER.length - 1) set({ activeStep: STEP_ORDER[idx + 1] });
  },

  prevStep: () => {
    const { activeStep } = get();
    const idx = STEP_ORDER.indexOf(activeStep);
    if (idx > 0) set({ activeStep: STEP_ORDER[idx - 1] });
  },

  setIsDirty: (v) => set({ isDirty: v }),

  addSource: (source) =>
    set((s) => ({
      sources: [...s.sources, source],
      isDirty: true,
    })),

  removeSource: (alias) =>
    set((s) => ({
      sources: s.sources.filter((src) => src.alias !== alias),
      joins: s.joins.filter((j) => j.sourceAlias !== alias),
      columns: s.columns.filter((c) => c.sourceAlias !== alias),
      filterFields: s.filterFields.filter((f) => f.sourceAlias !== alias),
      isDirty: true,
    })),

  addJoin: (join) =>
    set((s) => ({
      joins: [...s.joins, join],
      isDirty: true,
    })),

  removeJoin: (idx) =>
    set((s) => ({
      joins: s.joins.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  addColumn: (col) =>
    set((s) => ({
      columns: [...s.columns, col],
      isDirty: true,
    })),

  removeColumn: (idx) =>
    set((s) => ({
      columns: s.columns.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  updateColumn: (idx, patch) =>
    set((s) => ({
      columns: s.columns.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
      isDirty: true,
    })),

  addFilterField: (field) =>
    set((s) => ({
      filterFields: [...s.filterFields, field],
      isDirty: true,
    })),

  updateFilterField: (idx, patch) =>
    set((s) => ({
      filterFields: s.filterFields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
      isDirty: true,
    })),

  removeFilterField: (idx) =>
    set((s) => ({
      filterFields: s.filterFields.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  addParameter: (param) =>
    set((s) => ({
      parameters: [...s.parameters, param],
      isDirty: true,
    })),

  updateParameter: (idx, patch) =>
    set((s) => ({
      parameters: s.parameters.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
      isDirty: true,
    })),

  removeParameter: (idx) =>
    set((s) => ({
      parameters: s.parameters.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  addSort: (sort) =>
    set((s) => ({
      defaultSort: [...s.defaultSort, sort],
      isDirty: true,
    })),

  removeSort: (idx) =>
    set((s) => ({
      defaultSort: s.defaultSort.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  loadReport: async (reportId) => {
    const res = await api.get(`/api/reports/${reportId}`);
    const data = res.data;
    const report = data.report;
    const version = data.version;

    set({
      reportId: report.reportId,
      versionId: version?.versionId ?? null,
      reportName: report.reportName,
      reportCode: report.reportCode,
    });

    // Load visual definition if available
    if (version?.visualDefinitionJson) {
      try {
        const def = JSON.parse(version.visualDefinitionJson);
        set({
          sources: def.sources ?? [],
          joins: def.joins ?? [],
          columns: def.columns ?? [],
          filterFields: def.filterFields ?? [],
          parameters: def.parameters ?? [],
          defaultSort: def.defaultSort ?? [],
        });
      } catch {
        // malformed JSON — start fresh
      }
    }
  },

  fetchSourceColumns: async (sourceId) => {
    const { sourceColumnsCache } = get();
    if (sourceColumnsCache.has(sourceId)) {
      return sourceColumnsCache.get(sourceId)!;
    }
      const res = await api.get(`/api/data-sources/${sourceId}/columns`);
    const cols = (Array.isArray(res.data) ? res.data : res.data?.columns ?? []) as DataSourceColumn[];
    set((s) => {
      const cache = new Map(s.sourceColumnsCache);
      cache.set(sourceId, cols);
      return { sourceColumnsCache: cache };
    });
    return cols;
  },

  preview: async () => {
    const state = get();
    set({ previewLoading: true, previewError: "", previewSql: "" });
    try {
      const visualDef = buildVisualDef(state);
      const res = await api.post(
        `/api/reports/versions/${state.versionId ?? 0}/visual/preview`,
        { visualDef }
      );
      const data = res.data as { sql: string; valid: boolean; errors: string[] };
      if (!data.valid) {
        set({ previewError: data.errors.join("; "), previewSql: data.sql });
      } else {
        set({ previewSql: data.sql });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Preview failed";
      set({ previewError: msg });
      toast.error(msg);
    } finally {
      set({ previewLoading: false });
    }
  },

  previewRun: async () => {
    const state = get();
    set({ previewRunLoading: true, previewError: "", previewRows: [], previewColumns: [] });
    try {
      const visualDef = buildVisualDef(state);
      const res = await api.post(
        `/api/reports/versions/${state.versionId ?? 0}/visual/preview-run`,
        { visualDef }
      );
      const data = res.data as { sql: string; columns: Array<{ name: string; dbType: string }>; rows: unknown[][]; rowCount: number };
      set({ previewSql: data.sql, previewColumns: data.columns, previewRows: data.rows });
    } catch (err: unknown) {
      console.error("[previewRun] error:", err);
      // Extract meaningful error message from axios error response
      let msg = "Preview run failed";
      const axiosErr = err as { response?: { data?: { error?: { message?: string }; message?: string; errors?: string[] } }; message?: string };
      if (axiosErr.response?.data?.error?.message) {
        msg = axiosErr.response.data.error.message;
      } else if (axiosErr.response?.data?.message) {
        msg = axiosErr.response.data.message;
      } else if (axiosErr.response?.data?.errors?.length) {
        msg = axiosErr.response.data.errors.join("; ");
      } else if (axiosErr.message) {
        msg = axiosErr.message;
      }
      set({ previewError: msg });
      toast.error(msg);
    } finally {
      set({ previewRunLoading: false });
    }
  },

  save: async () => {
    const state = get();
    if (!state.reportId) {
      toast.error("Cannot save: Report ID is missing.");
      return;
    }
    set({ saveLoading: true });
    try {
      const visualDef = buildVisualDef(state);
      const res = await api.post(`/api/reports/${state.reportId}/visual/save`, {
        visualDef,
        versionId: state.versionId,
      });
      set({
        versionId: res.data.versionId,
        isDirty: false,
      });
      toast.success("Saved successfully");
    } catch (err: unknown) {
      console.error("[save] error:", err);
      let msg = "Failed to save";
      const axiosErr = err as { response?: { data?: { error?: { message?: string }; message?: string; errors?: string[] } }; message?: string };
      if (axiosErr.response?.data?.error?.message) {
        msg = axiosErr.response.data.error.message;
      } else if (axiosErr.response?.data?.message) {
        msg = axiosErr.response.data.message;
      } else if (axiosErr.response?.data?.errors?.length) {
        msg = axiosErr.response.data.errors.join("; ");
      } else if (axiosErr.message) {
        msg = axiosErr.message;
      }
      toast.error(msg);
    } finally {
      set({ saveLoading: false });
    }
  },

  publish: async () => {
    const state = get();
    if (!state.versionId) return;
    set({ publishLoading: true });
    try {
      // First save if dirty
      if (state.isDirty) {
        await get().save();
      }
      // Transition DRAFT → TESTING → PUBLISHED
      const versionId = get().versionId!;
      await api.post(`/api/reports/versions/${versionId}/transition`, { targetStatus: "TESTING" });
      await api.post(`/api/reports/versions/${versionId}/transition`, { targetStatus: "PUBLISHED" });
      toast.success("Published successfully");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to publish";
      toast.error(msg);
      throw err;
    } finally {
      set({ publishLoading: false });
    }
  },

  reset: () => {
    set({
      reportId: null,
      versionId: null,
      reportName: "",
      reportCode: "",
      isDirty: false,
      saveLoading: false,
      publishLoading: false,
      previewLoading: false,
      previewSql: "",
      previewError: "",
      previewRows: [],
      previewColumns: [],
      previewRunLoading: false,
      activeStep: "source",
      sources: [],
      joins: [],
      columns: [],
      filterFields: [],
      parameters: [],
      defaultSort: [],
    });
  },
}));
