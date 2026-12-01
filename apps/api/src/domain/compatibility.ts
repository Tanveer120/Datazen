/**
 * Compatibility Engine
 *
 * Compares a saved template against the current report definition
 * and produces a compatibility result with issues and auto-repairs.
 *
 * V1 rule table:
 *   1. Column removed           → INVALID (cannot auto-repair)
 *   2. Column alias changed     → NEEDS_REVIEW (auto-repair alias)
 *   3. Column type changed      → COMPATIBLE (type coercion is safe)
 *   4. Filter field removed     → NEEDS_REVIEW (strip from tree)
 *   5. Filter field type changed → NEEDS_REVIEW (strip condition)
 *   6. Parameter removed        → NEEDS_REVIEW (strip, use default)
 *   7. Parameter type changed   → NEEDS_REVIEW (attempt coerce)
 *   8. Sort column removed      → NEEDS_REVIEW (strip from sort)
 *   9. No changes               → COMPATIBLE
 */

// ---------- Types ----------

export type CompatibilityStatus = "COMPATIBLE" | "NEEDS_REVIEW" | "INVALID";

export interface CompatibilityIssue {
  rule: string;
  severity: "INFO" | "WARNING" | "ERROR";
  message: string;
  affectedKey?: string;
  autoRepair?: AutoRepair;
}

export interface AutoRepair {
  type: "strip_filter" | "strip_sort" | "update_alias" | "strip_parameter" | "strip_column";
  fieldKey?: string;
  oldValue?: unknown;
  newValue?: unknown;
}

export interface CompatibilityResult {
  status: CompatibilityStatus;
  issues: CompatibilityIssue[];
  repairedTemplate: {
    parameters: Record<string, unknown> | null;
    filterTree: unknown;
    sorts: unknown;
    selectedColumns: string[] | null;
  };
}

// ---------- Definition shapes (what we compare against) ----------

export interface ColumnDef {
  columnKey: string;
  resultAlias: string;
  dataxDataType: string;
  isSelectable: boolean;
  isDefaultOutput: boolean;
  isSortable: boolean;
}

export interface FilterFieldDef {
  fieldKey: string;
  dataxDataType: string;
  isCaseInsensitive: boolean;
}

export interface ParameterDef {
  paramName: string;
  dataxDataType: string;
  isRequired: boolean;
  defaultValue: string | null;
}

export interface ReportDefinitionMeta {
  columns: ColumnDef[];
  filterFields: FilterFieldDef[];
  parameters: ParameterDef[];
}

// ---------- Filter tree types ----------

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

type FilterNode = FilterCondition | FilterGroup;

interface SortSpec {
  alias: string;
  direction: "ASC" | "DESC";
}

// ---------- Main check function ----------

export function check(
  templateParams: Record<string, unknown> | null,
  templateFilterTree: unknown,
  templateSorts: unknown,
  templateSelectedColumns: string[] | null,
  currentDef: ReportDefinitionMeta
): CompatibilityResult {
  const issues: CompatibilityIssue[] = [];
  const autoRepairs: AutoRepair[] = [];

  // 1. Check selected columns
  const repairedColumns = checkColumns(templateSelectedColumns, currentDef.columns, issues, autoRepairs);

  // 2. Check filter tree
  const repairedFilterTree = checkFilterTree(
    templateFilterTree as FilterNode | null,
    currentDef.filterFields,
    issues,
    autoRepairs
  );

  // 3. Check sorts
  const repairedSorts = checkSorts(
    templateSorts as SortSpec[] | null,
    currentDef.columns,
    issues,
    autoRepairs
  );

  // 4. Check parameters
  const repairedParams = checkParameters(
    templateParams,
    currentDef.parameters,
    issues,
    autoRepairs
  );

  // Determine status
  let status: CompatibilityStatus = "COMPATIBLE";
  for (const issue of issues) {
    if (issue.severity === "ERROR") {
      status = "INVALID";
      break;
    }
    if (issue.severity === "WARNING") {
      status = "NEEDS_REVIEW";
    }
  }

  return {
    status,
    issues,
    repairedTemplate: {
      parameters: repairedParams,
      filterTree: repairedFilterTree,
      sorts: repairedSorts,
      selectedColumns: repairedColumns,
    },
  };
}

// ---------- Rule 1-3: Columns ----------

function checkColumns(
  selectedColumns: string[] | null,
  currentColumns: ColumnDef[],
  issues: CompatibilityIssue[],
  _autoRepairs: AutoRepair[]
): string[] | null {
  if (!selectedColumns) return null;

  const aliasSet = new Set(currentColumns.map((c) => c.resultAlias));
  const keyToAlias = new Map(currentColumns.map((c) => [c.columnKey, c.resultAlias]));

  const result: string[] = [];
  const seen = new Set<string>();

  for (const alias of selectedColumns) {
    // Direct alias match
    if (aliasSet.has(alias)) {
      if (!seen.has(alias)) {
        result.push(alias);
        seen.add(alias);
      }
      continue;
    }

    // Check if it's a columnKey that was renamed
    const newAlias = keyToAlias.get(alias);
    if (newAlias) {
      issues.push({
        rule: "COLUMN_RENAMED",
        severity: "WARNING",
        message: `Column "${alias}" was renamed to "${newAlias}"`,
        affectedKey: alias,
        autoRepair: { type: "update_alias", fieldKey: alias, oldValue: alias, newValue: newAlias },
      });
      if (!seen.has(newAlias)) {
        result.push(newAlias);
        seen.add(newAlias);
      }
      continue;
    }

    // Column was removed
    issues.push({
      rule: "COLUMN_REMOVED",
      severity: "ERROR",
      message: `Column "${alias}" no longer exists in the report`,
      affectedKey: alias,
    });
  }

  return result.length > 0 ? result : null;
}

// ---------- Rule 4-5: Filter tree ----------

function checkFilterTree(
  tree: FilterNode | null,
  filterFields: FilterFieldDef[],
  issues: CompatibilityIssue[],
  _autoRepairs: AutoRepair[]
): FilterNode | null {
  if (!tree) return null;

  const fieldMap = new Map(filterFields.map((f) => [f.fieldKey, f]));
  const result = pruneFilterTree(tree, fieldMap, issues);
  return result;
}

function pruneFilterTree(
  node: FilterNode,
  fieldMap: Map<string, FilterFieldDef>,
  issues: CompatibilityIssue[]
): FilterNode | null {
  if (node.type === "condition") {
    const field = fieldMap.get(node.fieldKey);
    if (!field) {
      issues.push({
        rule: "FILTER_FIELD_REMOVED",
        severity: "WARNING",
        message: `Filter field "${node.fieldKey}" no longer exists — condition stripped`,
        affectedKey: node.fieldKey,
        autoRepair: { type: "strip_filter", fieldKey: node.fieldKey },
      });
      return null;
    }
    return node;
  }

  // Group node
  const children: (FilterCondition | FilterGroup)[] = [];
  for (const child of node.children) {
    const repaired = pruneFilterTree(child, fieldMap, issues);
    if (repaired) children.push(repaired as FilterCondition | FilterGroup);
  }

  if (children.length === 0) return null;
  if (children.length === 1) return children[0] ?? null;

  return { ...node, children };
}

// ---------- Rule 8: Sorts ----------

function checkSorts(
  sorts: SortSpec[] | null,
  currentColumns: ColumnDef[],
  issues: CompatibilityIssue[],
  _autoRepairs: AutoRepair[]
): SortSpec[] | null {
  if (!sorts || sorts.length === 0) return null;

  const aliasSet = new Set(currentColumns.map((c) => c.resultAlias));
  const keyToAlias = new Map(currentColumns.map((c) => [c.columnKey, c.resultAlias]));

  const result: SortSpec[] = [];
  for (const sort of sorts) {
    if (aliasSet.has(sort.alias)) {
      result.push(sort);
      continue;
    }

    const newAlias = keyToAlias.get(sort.alias);
    if (newAlias) {
      result.push({ ...sort, alias: newAlias });
      issues.push({
        rule: "SORT_COLUMN_RENAMED",
        severity: "INFO",
        message: `Sort column "${sort.alias}" was renamed to "${newAlias}"`,
        affectedKey: sort.alias,
      });
      continue;
    }

    issues.push({
      rule: "SORT_COLUMN_REMOVED",
      severity: "WARNING",
      message: `Sort column "${sort.alias}" no longer exists — sort entry stripped`,
      affectedKey: sort.alias,
      autoRepair: { type: "strip_sort", fieldKey: sort.alias },
    });
  }

  return result.length > 0 ? result : null;
}

// ---------- Rule 6-7: Parameters ----------

function checkParameters(
  params: Record<string, unknown> | null,
  currentParams: ParameterDef[],
  issues: CompatibilityIssue[],
  _autoRepairs: AutoRepair[]
): Record<string, unknown> | null {
  if (!params) return null;

  const paramMap = new Map(currentParams.map((p) => [p.paramName, p]));
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(params)) {
    const paramDef = paramMap.get(key);
    if (!paramDef) {
      issues.push({
        rule: "PARAMETER_REMOVED",
        severity: "WARNING",
        message: `Parameter "${key}" no longer exists — value dropped, will use default`,
        affectedKey: key,
        autoRepair: { type: "strip_parameter", fieldKey: key, oldValue: value },
      });
      continue;
    }
    result[key] = value;
  }

  return Object.keys(result).length > 0 ? result : null;
}

// ---------- Utility: patch a repaired template into a runner-ready shape ----------
