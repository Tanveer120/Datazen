/**
 * Visual Query Builder
 *
 * Generates a complete SQL query from a VisualDefinition.
 * The generated SQL uses a PLACEHOLDER token so that the standard compiler
 * can inject runtime filter conditions at execution time.
 *
 * Output:
 * SELECT "e"."EMPLOYEE_ID" AS "EMP_ID", ...
 * FROM "HR"."EMPLOYEES" "e"
 * INNER JOIN "HR"."DEPARTMENTS" "d" ON ...
 * WHERE 1 = 1  [DATAX_FILTERS]
 * ORDER BY ...
 *
 * Placeholders like :P_STATUS are left in the SQL and will be populated
 * at compile time through the standard filter compilation pipeline.
 */

import type { VisualDefinition } from "./schema.js";
import { quoteIdentifier, isValidIdentifier } from "../compiler/identifiers.js";

function formatQualifiedColumn(ref: string): string {
  const parts = ref.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1] || !isValidIdentifier(parts[0]) || !isValidIdentifier(parts[1])) {
    throw new Error(`Invalid table column reference in join condition: ${ref}`);
  }
  return `${quoteIdentifier(parts[0])}.${quoteIdentifier(parts[1])}`;
}

// ---------- Types ----------

export interface VisualQueryOutput {
  /** The generated SQL with DATAX_FILTERS placeholder */
  sql: string;
  /** Column metadata for the compiler */
  columns: Array<{
    columnKey: string;
    resultAlias: string;
    sourceExpression: string;
    displayLabel: string;
    dataxDataType: string;
    isSelectable: boolean;
    isDefaultOutput: boolean;
    isSortable: boolean;
    displayOrder: number;
  }>;
  /** Filter field metadata for the compiler */
  filterFields: Array<{
    fieldKey: string;
    displayLabel: string;
    expression: string;
    dataxDataType: string;
    isCaseInsensitive: boolean;
    displayOrder: number;
    operators: string[];
  }>;
  /** Parameter metadata */
  parameters: Array<{
    paramName: string;
    displayLabel: string;
    dataxDataType: string;
    isRequired: boolean;
    defaultValue?: string;
    uiControl: string;
    displayOrder: number;
    isSensitive: boolean;
  }>;
  /** Default sort specs */
  defaultSort: Array<{ resultAlias: string; direction: "ASC" | "DESC" }>;
}

// ---------- FROM + JOINs ----------

function buildFromAndJoinClauses(def: VisualDefinition): { fromClause: string; joinWhereClauses: string[] } {
  const first = def.sources[0];
  if (!first) throw new Error("No sources defined in visual definition");
  const main = first;
  let fromClause = `FROM ${quoteIdentifier(main.oracleOwner)}.${quoteIdentifier(main.oracleName)} ${quoteIdentifier(main.alias)}`;
  const joinWhereClauses: string[] = [];

  for (const join of def.joins) {
    const src = def.sources.find((s) => s.alias === join.sourceAlias);
    if (!src) throw new Error(`Join references unknown source alias: ${join.sourceAlias}`);

    const onClause = join.on
      .map((c) => `${formatQualifiedColumn(c.left)} = ${formatQualifiedColumn(c.right)}`)
      .join(" AND ");

    if (join.type === "EQUAL") {
      fromClause += `, ${quoteIdentifier(src.oracleOwner)}.${quoteIdentifier(src.oracleName)} ${quoteIdentifier(src.alias)}`;
      joinWhereClauses.push(onClause);
    } else {
      fromClause += `\n  ${join.type} JOIN ${quoteIdentifier(src.oracleOwner)}.${quoteIdentifier(src.oracleName)} ${quoteIdentifier(src.alias)} ON ${onClause}`;
    }
  }

  return { fromClause, joinWhereClauses };
}

// ---------- SELECT projection ----------

function buildSelectClause(def: VisualDefinition): string {
  const colExprs = def.columns.map((col) => {
    const qualified = `${quoteIdentifier(col.sourceAlias)}.${quoteIdentifier(col.columnName)}`;
    return `  ${qualified} AS ${quoteIdentifier(col.resultAlias)}`;
  });
  return `SELECT\n${colExprs.join(",\n")}`;
}

// ---------- ORDER BY ----------

function buildOrderByClause(def: VisualDefinition): string {
  if (def.defaultSort.length === 0) return "";
  const parts = def.defaultSort.map((s) => `${quoteIdentifier(s.resultAlias)} ${s.direction}`);
  return `ORDER BY ${parts.join(", ")}`;
}

// ---------- Filter expression generator ----------

function buildFilterExpression(field: { sourceAlias: string; columnName: string; isCaseInsensitive: boolean; dataxDataType: string }): string {
  const qualified = `${quoteIdentifier(field.sourceAlias)}.${quoteIdentifier(field.columnName)}`;
  if (field.isCaseInsensitive && field.dataxDataType === "TEXT") {
    return `UPPER(${qualified})`;
  }
  return qualified;
}

// ---------- Main builder ----------

export function buildVisualQuery(def: VisualDefinition): VisualQueryOutput {
  const selectClause = buildSelectClause(def);
  const { fromClause, joinWhereClauses } = buildFromAndJoinClauses(def);
  const orderByClause = buildOrderByClause(def);

  // Build the SQL with PLACEHOLDER for runtime filters
  let whereStr = "1 = 1";
  if (joinWhereClauses.length > 0) {
    whereStr += " AND " + joinWhereClauses.join(" AND ");
  }

  let sql = `${selectClause}\n${fromClause}\nWHERE ${whereStr} /* DATAZEN_FILTERS */`;
  if (orderByClause) {
    sql += `\n${orderByClause}`;
  }

  // Build column metadata
  const columns = def.columns.map((col) => ({
    columnKey: col.resultAlias.toLowerCase(),
    resultAlias: col.resultAlias,
    sourceExpression: `${quoteIdentifier(col.sourceAlias)}.${quoteIdentifier(col.columnName)}`,
    displayLabel: col.displayLabel,
    dataxDataType: col.dataxDataType,
    isSelectable: col.isSelectable,
    isDefaultOutput: col.isDefaultOutput,
    isSortable: col.isSortable,
    displayOrder: col.displayOrder,
  }));

  // Build filter field metadata
  const filterFields = def.filterFields.map((field) => ({
    fieldKey: field.fieldKey,
    displayLabel: field.displayLabel,
    expression: buildFilterExpression(field),
    dataxDataType: field.dataxDataType,
    isCaseInsensitive: field.isCaseInsensitive,
    displayOrder: field.displayOrder,
    operators: field.operators,
  }));

  // Build parameter metadata
  const parameters = def.parameters.map((p) => ({
    paramName: p.paramName,
    displayLabel: p.displayLabel,
    dataxDataType: p.dataxDataType,
    isRequired: p.isRequired,
    defaultValue: p.defaultValue,
    uiControl: p.uiControl,
    displayOrder: p.displayOrder,
    isSensitive: p.isSensitive,
    isMultiValue: p.isMultiValue ?? false,
  }));

  return {
    sql,
    columns,
    filterFields,
    parameters,
    defaultSort: def.defaultSort,
  };
}

// ---------- Preview (no PLACEHOLDER, no pagination) ----------

export function buildVisualPreview(def: VisualDefinition): VisualQueryOutput {
  const result = buildVisualQuery(def);
  // Remove the PLACEHOLDER and add a dummy WHERE that always passes
  // so the preview can run standalone
  result.sql = result.sql.replace(" /* DATAZEN_FILTERS */", "").replace(" /* DATAX_FILTERS */", "");
  return result;
}
