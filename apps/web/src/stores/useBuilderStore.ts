import { create } from "zustand";
import { api } from "@/lib/api";
import { toast } from "./useToastStore";
import type { AxiosError } from "axios";

type ApiError = AxiosError<{ error?: { message?: string } }>;

export interface ColumnMeta {
  columnKey: string;
  resultAlias: string;
  sourceExpression: string;
  displayLabel: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isSelectable: boolean;
  isDefaultOutput: boolean;
  isSortable: boolean;
  isSensitive: boolean;
  formatMask: string;
  displayOrder: number;
}

export interface FilterFieldMeta {
  fieldKey: string;
  displayLabel: string;
  expression: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isCaseInsensitive: boolean;
  displayOrder: number;
  operators: string[];
}

export interface ParameterMeta {
  paramName: string;
  displayLabel: string;
  dataxDataType: "TEXT" | "NUMBER" | "DATE" | "CLOB";
  isRequired: boolean;
  defaultValue: string;
  defaultExpression: string;
  uiControl: "DATE" | "NUMBER" | "TEXT" | "SELECT";
  isSensitive: boolean;
  displayOrder: number;
}

export interface DescribeResponse {
  sqlHash: string;
  columns: Array<{
    oracleName: string;
    resultAlias: string;
    displayLabel: string;
    dataxDataType: string;
    isExpression: boolean;
  }>;
  bindNames: string[];
  wrappability: { classification: string; warnings: Array<{ message: string }> };
  warnings: string[];
  errors: string[];
  success: boolean;
}

export interface TestResult {
  sql: string;
  columns: Array<{ name: string; dbType: string }>;
  rows: Record<string, unknown>[];
  rowCount: number;
  elapsedMs: number;
  truncated: boolean;
}

interface BuilderState {
  reportId: number | null;
  versionId: number | null;
  versionStatus: "DRAFT" | "TESTING" | "PUBLISHED" | "ARCHIVED" | null;
  sql: string;
  filterMode: "WRAP" | "PLACEHOLDER";
  columns: ColumnMeta[];
  filterFields: FilterFieldMeta[];
  parameters: ParameterMeta[];
  describeResult: DescribeResponse | null;
  testResult: TestResult | null;
  activeTab: "columns" | "filters" | "parameters" | "test";
  isDirty: boolean;
  describeLoading: boolean;
  testLoading: boolean;
  saveLoading: boolean;
  reportName: string;
  reportCode: string;

  setSql: (sql: string) => void;
  setFilterMode: (mode: "WRAP" | "PLACEHOLDER") => void;
  setActiveTab: (tab: "columns" | "filters" | "parameters" | "test") => void;
  setReportMeta: (id: number, vid: number, name: string, code: string) => void;

  loadReport: (reportId: number) => Promise<void>;
  createDraft: () => Promise<void>;
  runDescribe: () => Promise<void>;
  runTest: (params?: Record<string, unknown>) => Promise<void>;
  saveDraft: () => Promise<void>;
  updateColumn: (idx: number, patch: Partial<ColumnMeta>) => void;
  updateFilterField: (idx: number, patch: Partial<FilterFieldMeta>) => void;
  updateParameter: (idx: number, patch: Partial<ParameterMeta>) => void;
  addFilterField: () => void;
  removeFilterField: (idx: number) => void;
  addParameter: () => void;
  removeParameter: (idx: number) => void;
}

function mapColumnsFromApi(columns: Record<string, unknown>[]): ColumnMeta[] {
  return columns.map((c, idx) => ({
    columnKey: c.columnKey as string,
    resultAlias: c.resultAlias as string,
    sourceExpression: c.sourceExpression as string,
    displayLabel: c.displayLabel as string,
    dataxDataType: c.dataxDataType as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    isSelectable: c.isSelectable === true,
    isDefaultOutput: c.isDefaultOutput === true,
    isSortable: c.isSortable === true,
    isSensitive: c.isSensitive === true,
    formatMask: (c.formatMask as string) ?? "",
    displayOrder: (c.displayOrder as number) ?? idx + 1,
  }));
}

function mapFilterFieldsFromApi(filters: Record<string, unknown>[]): FilterFieldMeta[] {
  return filters.map((f, idx) => ({
    fieldKey: f.fieldKey as string,
    displayLabel: f.displayLabel as string,
    expression: f.expression as string,
    dataxDataType: f.dataxDataType as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    isCaseInsensitive: f.isCaseInsensitive === true,
    displayOrder: (f.displayOrder as number) ?? idx + 1,
    operators: [],
  }));
}

function mapParametersFromApi(parameters: Record<string, unknown>[]): ParameterMeta[] {
  return parameters.map((p, idx) => ({
    paramName: p.paramName as string,
    displayLabel: p.displayLabel as string,
    dataxDataType: p.dataxDataType as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    isRequired: p.isRequired === true,
    defaultValue: (p.defaultValue as string) ?? "",
    defaultExpression: (p.defaultExpression as string) ?? "",
    uiControl: (p.uiControl as "DATE" | "NUMBER" | "TEXT" | "SELECT") ?? "TEXT",
    isSensitive: p.isSensitive === true,
    displayOrder: (p.displayOrder as number) ?? idx + 1,
  }));
}

function columnsFromDescribe(resp: DescribeResponse): ColumnMeta[] {
  return resp.columns.map((c, idx) => ({
    columnKey: c.resultAlias.toLowerCase(),
    resultAlias: c.resultAlias,
    sourceExpression: c.isExpression ? c.oracleName : `"DX_BASE"."${c.oracleName}"`,
    displayLabel: c.displayLabel,
    dataxDataType: c.dataxDataType as ColumnMeta["dataxDataType"],
    isSelectable: true,
    isDefaultOutput: true,
    isSortable: c.dataxDataType !== "CLOB",
    isSensitive: false,
    formatMask: "",
    displayOrder: idx + 1,
  }));
}

export const useBuilderStore = create<BuilderState>()((set, get) => ({
  reportId: null,
  versionId: null,
  versionStatus: null,
  sql: "",
  filterMode: "WRAP" as const,
  columns: [],
  filterFields: [],
  parameters: [],
  describeResult: null,
  testResult: null,
  activeTab: "columns" as const,
  isDirty: false,
  describeLoading: false,
  testLoading: false,
  saveLoading: false,
  reportName: "",
  reportCode: "",

  setSql: (sql) => set({ sql, isDirty: true }),
  setFilterMode: (filterMode) => set({ filterMode, isDirty: true }),
  setActiveTab: (activeTab) => set({ activeTab }),
  setReportMeta: (reportId, versionId, reportName, reportCode) =>
    set({ reportId, versionId, reportName, reportCode }),

  loadReport: async (reportId) => {
    const res = await api.get(`/api/reports/${reportId}`);
    const data = res.data;
    const report = data.report;
    const version = data.version;
    set({
      reportId: report.reportId,
      versionId: version?.versionId ?? null,
      versionStatus: version?.status ?? null,
      reportName: report.reportName,
      reportCode: report.reportCode,
      sql: version?.sqlText ?? "",
      filterMode: (version?.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
      columns: mapColumnsFromApi(data.columns ?? []),
      filterFields: mapFilterFieldsFromApi(data.filterFields ?? []),
      parameters: mapParametersFromApi(data.parameters ?? []),
      isDirty: false,
    });
  },

  createDraft: async () => {
    const { versionId } = get();
    if (!versionId) return;
    try {
      const res = await api.post(`/api/reports/versions/${versionId}/clone`);
      const newVersion = res.data.version;
      set({
        versionId: newVersion.versionId,
        versionStatus: newVersion.status,
      });
      toast.success("Draft created");
    } catch (e) {
      const err = e as ApiError;
      const msg = err.response?.data?.error?.message || "Failed to create draft";
      toast.error(msg);
      throw e;
    }
  },

  runDescribe: async () => {
    const { versionId, sql, filterMode } = get();
    if (!versionId || !sql.trim()) return;
    set({ describeLoading: true, describeResult: null });
    try {
      const res = await api.post(`/api/reports/versions/${versionId}/describe`, {
        sql,
        filterMode,
      });
      const data = res.data as DescribeResponse;
      
      if (data.success) {
        // Backend successfully ran applyDescribeResults, so we fetch the updated state directly from DB
        const detailRes = await api.get(`/api/reports/versions/${versionId}`);
        const vData = detailRes.data;
        
        set({
          describeResult: data,
          columns: mapColumnsFromApi(vData.columns ?? []),
          filterFields: mapFilterFieldsFromApi(vData.filterFields ?? []),
          parameters: mapParametersFromApi(vData.parameters ?? []),
          isDirty: false,
        });
      } else {
        // If it failed validation, we just set the describeResult to show errors
        set({
          describeResult: data,
          columns: columnsFromDescribe(data),
          filterFields: [],
          isDirty: false,
        });
      }
    } catch (e) {
      const err = e as ApiError;
      const msg = err.response?.data?.error?.message || "Failed to describe SQL";
      toast.error(msg);
    } finally {
      set({ describeLoading: false });
    }
  },

  runTest: async (params?: Record<string, unknown>) => {
    const { versionId } = get();
    if (!versionId) return;
    set({ testLoading: true, testResult: null });
    try {
      const res = await api.post(`/api/reports/versions/${versionId}/test`, {
        parameters: params ?? {},
        maxRows: 100,
      });
      set({ testResult: res.data as TestResult, activeTab: "test" });
    } catch (e) {
      const err = e as ApiError;
      const msg = err.response?.data?.error?.message || "Failed to run test";
      toast.error(msg);
    } finally {
      set({ testLoading: false });
    }
  },

  saveDraft: async () => {
    const { versionId, sql, columns, filterFields, parameters } = get();
    if (!versionId) return;
    set({ saveLoading: true });
    try {
      await api.put(`/api/reports/versions/${versionId}/definition`, {
        sqlText: sql,
        columns: columns.map((c) => ({
          columnKey: c.columnKey,
          resultAlias: c.resultAlias,
          sourceExpression: c.sourceExpression,
          displayLabel: c.displayLabel,
          dataxDataType: c.dataxDataType,
          isSelectable: c.isSelectable,
          isDefaultOutput: c.isDefaultOutput,
          isSortable: c.isSortable,
          isSensitive: c.isSensitive,
          displayOrder: c.displayOrder,
          formatMask: c.formatMask || undefined,
        })),
        filterFields: filterFields.map((f) => ({
          fieldKey: f.fieldKey,
          displayLabel: f.displayLabel,
          expression: f.expression,
          dataxDataType: f.dataxDataType,
          isCaseInsensitive: f.isCaseInsensitive,
          displayOrder: f.displayOrder,
          operators: f.operators,
        })),
        parameters: parameters.map((p) => ({
          paramName: p.paramName,
          displayLabel: p.displayLabel,
          dataxDataType: p.dataxDataType,
          isRequired: p.isRequired,
          defaultValue: p.defaultValue || undefined,
          defaultExpression: p.defaultExpression || undefined,
          uiControl: p.uiControl,
          isSensitive: p.isSensitive,
          displayOrder: p.displayOrder,
        })),
      });
      set({ isDirty: false });
    } catch (e) {
      const err = e as ApiError;
      const msg = err.response?.data?.error?.message || "Failed to save draft";
      toast.error(msg);
    } finally {
      set({ saveLoading: false });
    }
  },

  updateColumn: (idx, patch) =>
    set((s) => ({
      columns: s.columns.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
      isDirty: true,
    })),

  updateFilterField: (idx, patch) =>
    set((s) => ({
      filterFields: s.filterFields.map((f, i) => (i === idx ? { ...f, ...patch } : f)),
      isDirty: true,
    })),

  updateParameter: (idx, patch) =>
    set((s) => ({
      parameters: s.parameters.map((p, i) => (i === idx ? { ...p, ...patch } : p)),
      isDirty: true,
    })),

  addFilterField: () =>
    set((s) => ({
      filterFields: [
        ...s.filterFields,
        {
          fieldKey: `filter_${s.filterFields.length + 1}`,
          displayLabel: `Filter ${s.filterFields.length + 1}`,
          expression: "",
          dataxDataType: "TEXT" as const,
          isCaseInsensitive: true,
          displayOrder: s.filterFields.length + 1,
          operators: ["EQ"],
        },
      ],
      isDirty: true,
    })),

  removeFilterField: (idx) =>
    set((s) => ({
      filterFields: s.filterFields.filter((_, i) => i !== idx),
      isDirty: true,
    })),

  addParameter: () =>
    set((s) => ({
      parameters: [
        ...s.parameters,
        {
          paramName: `P_PARAM_${s.parameters.length + 1}`,
          displayLabel: `Parameter ${s.parameters.length + 1}`,
          dataxDataType: "TEXT" as const,
          isRequired: true,
          defaultValue: "",
          defaultExpression: "",
          uiControl: "TEXT" as const,
          isSensitive: false,
          displayOrder: s.parameters.length + 1,
        },
      ],
      isDirty: true,
    })),

  removeParameter: (idx) =>
    set((s) => ({
      parameters: s.parameters.filter((_, i) => i !== idx),
      isDirty: true,
    })),
}));
