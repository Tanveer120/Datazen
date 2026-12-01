/**
 * Compiler Pipeline — main entry point
 *
 * Orchestrates the full compilation of a user execution request into a final SQL query + bind params.
 *
 * Pipeline:
 *  1. Validate identifiers
 *  2. Build projection (SELECT columns)
 *  3. Compile filters (WHERE conditions) → filter SQL + filter binds
 *  4. Compile sort (ORDER BY)
 *  5. Compute pagination (OFFSET/FETCH)
 *  6. Build base query (combine all pieces)
 *  7. Safety assertion
 */

import type { FilterNode } from "./filterTree.js";
import { BindMap } from "./binds.js";
import { buildProjection, type ColumnMeta } from "./projection.js";
import { compileFilters, type FilterFieldMeta } from "./filters.js";
import { compileSort, type SortSpec } from "./sort.js";
import { computePagination } from "./pagination.js";
import { assertNoLiterals, assertFieldKeysExist } from "./assertions.js";
import { buildBaseQuery, buildCountQuery } from "./baseQuery.js";

// ---------- Types ----------

export interface CompileInput {
  /** Admin SQL (from version metadata) */
  adminSql: string;
  /** WRAP or PLACEHOLDER */
  filterMode: "WRAP" | "PLACEHOLDER";
  /** Column metadata */
  columns: ColumnMeta[];
  /** Filter field metadata */
  filterFields: FilterFieldMeta[];
  /** User-submitted filter tree */
  filterTree?: FilterNode | null;
  /** Sort specifications */
  sorts?: SortSpec[];
  /** Selected column aliases (column picker) */
  selectedColumns?: string[];
  /** Admin bind parameters (from version metadata) */
  adminBinds?: Record<string, unknown>;
  /** Page (1-based) */
  page: number;
  /** Page size */
  pageSize: number;
  /** Optional maxLimit override (e.g. for export) */
  maxLimit?: number;
}

export interface CompileOutput {
  sql: string;
  countSql: string;
  bindParams: Record<string, unknown>;
  filterSql: string | null;
  sortSql: string | null;
}

// ---------- Pipeline ----------

export function compile(input: CompileInput): CompileOutput {
  const {
    adminSql,
    filterMode,
    columns,
    filterFields,
    filterTree,
    sorts,
    selectedColumns,
    adminBinds = {},
    page,
    pageSize,
  } = input;

  // 1. Validate filter tree field keys
  if (filterTree) {
    assertFieldKeysExist(filterTree, filterFields);
  }

  // 2. Build projection
  const projection = buildProjection(columns, selectedColumns);

  // 3. Compile filters
  const binds = new BindMap();
  const filterSql = compileFilters(filterTree, filterFields, binds);

  // 4. Compile sort
  const sortSql = compileSort(sorts, new Set(columns.map((c) => c.resultAlias)));

  // 5. Compute pagination
  const { offset, limit } = computePagination({ page, pageSize, maxLimit: input.maxLimit });

  // 6. Build base query
  const { sql } = buildBaseQuery({
    adminSql,
    filterMode,
    columns: projection.map((p) => {
      // Extract the alias from ' "ALIAS" AS "ALIAS" '
      const m = p.match(/^"([^"]+)"/);
      return (m ? m[1] : p)!;
    }),
    filterSql: filterSql ? `AND ${filterSql}` : "",
    sortSql: sortSql ?? "",
    offset,
    limit,
  });

  // 6b. Build count query
  const { sql: countSql } = buildCountQuery({
    adminSql,
    filterMode,
    filterSql: filterSql ? `AND ${filterSql}` : "",
  });

  // 7. Safety assertion (defense-in-depth)
  assertNoLiterals(sql);

  // 8. Merge binds
  const bindParams = binds.toParams();
  bindParams.dx_offset = offset;
  bindParams.dx_limit = limit;
  Object.assign(bindParams, adminBinds);

  return {
    sql,
    countSql,
    bindParams,
    filterSql,
    sortSql,
  };
}

// Re-export everything for convenience
export { BindMap } from "./binds.js";
export { buildProjection, buildCountProjection } from "./projection.js";
export { compileFilters } from "./filters.js";
export { compileSort } from "./sort.js";
export { computePagination } from "./pagination.js";
export { assertNoLiterals, assertFieldKeysExist } from "./assertions.js";
export { pruneTree, validateTree, authorizeTree, FilterTreeSchema } from "./filterTree.js";
export type { FilterNode, FilterCondition, FilterGroup } from "./filterTree.js";
export { OPERATORS, getOperator, isSupportedOperator, getDefaultOperators } from "./operators.js";
export { isValidIdentifier, quoteIdentifier } from "./identifiers.js";
