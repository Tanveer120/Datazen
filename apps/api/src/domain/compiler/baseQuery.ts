/**
 * Base Query Builder
 *
 * Builds the base SQL query for execution, handling both WRAP and PLACEHOLDER modes.
 *
 * WRAP mode:
 *   SELECT columns FROM ( admin_sql ) DX_BASE WHERE 1=1 filters ORDER BY sort OFFSET offset ROWS FETCH NEXT limit ROWS ONLY
 *
 * PLACEHOLDER mode:
 *   SELECT columns FROM ( admin_sql_with_placeholder_replaced ) DX_BASE WHERE 1=1 ORDER BY sort OFFSET offset ROWS FETCH NEXT limit ROWS ONLY
 *
 * In PLACEHOLDER mode, the filter conditions replace the placeholder token
 * inside the admin's SQL, so the outer WHERE is just for safety (always true).
 */

import { replacePlaceholder } from "../sql/placeholder.js";

// ---------- Types ----------

export type FilterMode = "WRAP" | "PLACEHOLDER";

export interface BaseQueryInput {
  /** The admin's SQL query (cleaned, validated) */
  adminSql: string;
  /** Filter mode */
  filterMode: FilterMode;
  /** Output column aliases to select */
  columns: string[];
  /** Filter SQL fragment (e.g., "AND STATUS = :P_STATUS") */
  filterSql?: string;
  /** Sort specification (e.g., '"USERNAME" ASC') */
  sortSql?: string;
  /** Page offset (0-based) */
  offset: number;
  /** Page limit */
  limit: number;
}

export interface BaseQueryOutput {
  /** The final SQL query */
  sql: string;
  /** Bind parameter names in order */
  bindNames: string[];
}

// ---------- Builder ----------

export function buildBaseQuery(input: BaseQueryInput): BaseQueryOutput {
  const {
    adminSql,
    filterMode,
    columns,
    filterSql = "",
    sortSql = "",
  } = input;

  const bindNames: string[] = [];
  let innerSql: string;
  let tokenFound = false;

  if (filterMode === "PLACEHOLDER") {
    // Replace the placeholder token with filter conditions
    const filterFragment = filterSql || "AND 1 = 1";
    innerSql = replacePlaceholder(adminSql, filterFragment);

    // Track whether the placeholder was actually found
    tokenFound = innerSql !== adminSql;
  } else {
    // WRAP mode: admin SQL becomes a derived table
    innerSql = adminSql;
  }

  // Build column list
  const colList = columns.length > 0
    ? columns.map((c) => `"DX_BASE"."${c}"`).join(", ")
    : "*";

  // Build outer query
  let outerSql: string;

  if (filterMode === "WRAP") {
    // WRAP mode: wrap in derived table with outer WHERE
    outerSql = `SELECT ${colList} FROM ( ${innerSql} ) "DX_BASE" WHERE 1 = 1`;

    if (filterSql) {
      outerSql += ` ${filterSql}`;
    }
  } else {
    // PLACEHOLDER mode: if token was found, filters are already inside;
    // if token was NOT found, append filterSql to outer WHERE as fallback
    outerSql = `SELECT ${colList} FROM ( ${innerSql} ) "DX_BASE" WHERE 1 = 1`;

    if (!tokenFound && filterSql) {
      outerSql += ` ${filterSql}`;
    }
  }

  // Add sorting
  if (sortSql) {
    outerSql += ` ORDER BY ${sortSql}`;
  }

  // Add pagination
  bindNames.push("dx_offset", "dx_limit");
  outerSql += ` OFFSET :dx_offset ROWS FETCH NEXT :dx_limit ROWS ONLY`;

  return {
    sql: outerSql,
    bindNames,
  };
}

// ---------- Count query ----------

/**
 * Build a count query to get total rows without pagination.
 */
export function buildCountQuery(input: Omit<BaseQueryInput, "columns" | "sortSql" | "offset" | "limit">): BaseQueryOutput {
  const { adminSql, filterMode, filterSql = "" } = input;

  let innerSql: string;
  let tokenFound = false;

  if (filterMode === "PLACEHOLDER") {
    const filterFragment = filterSql || "AND 1 = 1";
    innerSql = replacePlaceholder(adminSql, filterFragment);
    tokenFound = innerSql !== adminSql;
  } else {
    innerSql = adminSql;
  }

  let countSql: string;

  if (filterMode === "WRAP") {
    countSql = `SELECT COUNT(*) AS "TOTAL" FROM ( ${innerSql} ) "DX_BASE" WHERE 1 = 1`;
    if (filterSql) {
      countSql += ` ${filterSql}`;
    }
  } else {
    countSql = `SELECT COUNT(*) AS "TOTAL" FROM ( ${innerSql} ) "DX_BASE" WHERE 1 = 1`;
    if (!tokenFound && filterSql) {
      countSql += ` ${filterSql}`;
    }
  }

  return {
    sql: countSql,
    bindNames: [],
  };
}

// ---------- Preview query ----------

/**
 * Build a preview query with a small row limit for testing.
 */
export function buildPreviewQuery(input: Omit<BaseQueryInput, "offset" | "limit" | "filterSql" | "sortSql">): BaseQueryOutput {
  return buildBaseQuery({
    ...input,
    offset: 0,
    limit: 100,
  });
}
