/**
 * Wrappability Classifier
 *
 * After a query passes basic validation, this module classifies what
 * DataZen can and cannot do with it, producing structured warnings.
 *
 * Classification:
 *  - WRAP-CLEAN: query can be wrapped directly with no caveats
 *  - WRAP-PERF-CAVEAT: query wraps but has performance considerations
 *  - PLACEHOLDER-REQUIRED: query cannot be safely wrapped (ORDER BY in subq, etc.)
 *  - UNSUPPORTED: query uses features DataZen V1 cannot handle
 */

import { stripComments } from "./validator.js";

// ---------- Types ----------

export type WrappabilityClassification =
  | "WRAP-CLEAN"
  | "WRAP-PERF-CAVEAT"
  | "PLACEHOLDER-REQUIRED"
  | "UNSUPPORTED";

export interface WrappabilityWarning {
  code: string;
  message: string;
  severity: "info" | "warning" | "error";
}

export interface WrappabilityResult {
  classification: WrappabilityClassification;
  warnings: WrappabilityWarning[];
}

// ---------- Detectors ----------

/**
 * Detect aggregate/window functions that affect wrapping.
 * - GROUP BY: outer WHERE before GROUP BY is safe, but SELECT alias references
 *   inside HAVING cannot use outer aliases in Oracle.
 * - Analytic/window functions: ROW_NUMBER, RANK, DENSE_RANK, LEAD, LAG, etc.
 */
function detectAnalyticFunctions(sql: string): boolean {
  return /\b(ROW_NUMBER|RANK|DENSE_RANK|LEAD|LAG|NTILE|FIRST_VALUE|LAST_VALUE|NTH_VALUE|OVER)\s*\(/i.test(
    sql
  );
}

function detectGroupBy(sql: string): boolean {
  return /\bGROUP\s+BY\b/i.test(sql);
}

function detectHaving(sql: string): boolean {
  return /\bHAVING\b/i.test(sql);
}

function detectUnion(sql: string): boolean {
  return /\b(UNION|INTERSECT|MINUS|EXCEPT)\b/i.test(sql);
}

function detectRownum(sql: string): boolean {
  return /\bROWNUM\b/i.test(sql);
}

function detectSubquery(sql: string): boolean {
  // Simple heuristic: SELECT inside parentheses
  let depth = 0;
  let inString = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inString) { inString = true; continue; }
    if (ch === "'" && inString) {
      if (i + 1 < sql.length && sql[i + 1] === "'") { i++; continue; }
      inString = false;
      continue;
    }
    if (inString) continue;
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth > 0 && sql.substring(i).match(/^\s*SELECT\b/i)) return true;
  }
  return false;
}

function detectForUpdate(sql: string): boolean {
  return /\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE)\b/i.test(sql) ||
    /\bLOCK\s+IN\s+SHARE\s+MODE\b/i.test(sql);
}

function detectDml(sql: string): boolean {
  return /^\s*(INSERT|UPDATE|DELETE|MERGE|EXECUTE|CALL)\b/i.test(sql);
}

function detectPlSql(sql: string): boolean {
  return /^\s*(DECLARE|BEGIN|CREATE\s+(PROCEDURE|FUNCTION|PACKAGE|TRIGGER))\b/i.test(sql);
}

// ---------- Main classifier ----------

export function classifyWrappability(sql: string): WrappabilityResult {
  const warnings: WrappabilityWarning[] = [];
  const cleaned = stripComments(sql).trim();

  // Hard blockers
  if (detectDml(cleaned)) {
    return {
      classification: "UNSUPPORTED",
      warnings: [{ code: "DML", message: "DML statements (INSERT/UPDATE/DELETE/MERGE) are not allowed", severity: "error" }],
    };
  }
  if (detectPlSql(cleaned)) {
    return {
      classification: "UNSUPPORTED",
      warnings: [{ code: "PLSQL", message: "PL/SQL blocks are not allowed", severity: "error" }],
    };
  }
  if (detectForUpdate(cleaned)) {
    return {
      classification: "UNSUPPORTED",
      warnings: [{ code: "FOR_UPDATE", message: "FOR UPDATE / FOR SHARE clauses are not allowed", severity: "error" }],
    };
  }

  // ROWNUM: cannot wrap safely — row filtering must happen inside the subquery
  if (detectRownum(cleaned)) {
    warnings.push({
      code: "ROWNUM",
      message: "ROWNUM detected — filter conditions cannot be injected outside the query. Use PLACEHOLDER mode and place /* DATAX_FILTERS */ inside the query.",
      severity: "warning",
    });
  }

  // Analytic functions: WHERE after OVER is a semantic issue in WRAP mode
  const hasAnalytic = detectAnalyticFunctions(cleaned);
  if (hasAnalytic) {
    warnings.push({
      code: "ANALYTIC_FUNCTION",
      message: "Analytic/window function detected — outer WHERE filters rows before the window function executes, which may produce unexpected results. Consider PLACEHOLDER mode.",
      severity: "warning",
    });
  }

  // GROUP BY: generally fine, but HAVING cannot reference outer aliases
  const hasGroupBy = detectGroupBy(cleaned);
  if (hasGroupBy) {
    warnings.push({
      code: "GROUP_BY",
      message: "GROUP BY detected — filter injection happens before grouping. Column aliases from the SELECT list cannot be used in injected filters.",
      severity: "info",
    });
  }

  // UNION: wrapping works but column names may vary across branches
  if (detectUnion(cleaned)) {
    warnings.push({
      code: "UNION",
      message: "UNION/INTERSECT/MINUS detected — column names are taken from the first branch. Ensure consistent column naming across all branches.",
      severity: "warning",
    });
  }

  // HAVING
  if (detectHaving(cleaned)) {
    warnings.push({
      code: "HAVING",
      message: "HAVING clause detected — injected filters apply at the WHERE level, not the HAVING level.",
      severity: "info",
    });
  }

  // Subqueries: generally fine but worth noting
  if (detectSubquery(cleaned)) {
    warnings.push({
      code: "SUBQUERY",
      message: "Subquery detected — ensure the query is wrappable as a derived table.",
      severity: "info",
    });
  }

  // Classify
  let classification: WrappabilityClassification;

  const hasBlockingWarning = warnings.some((w) => w.severity === "error");
  if (hasBlockingWarning) {
    classification = "UNSUPPORTED";
  } else if (
    warnings.some((w) => w.code === "ROWNUM")
  ) {
    // ROWNUM means WRAP won't work correctly
    classification = "PLACEHOLDER-REQUIRED";
  } else if (
    warnings.some((w) => w.severity === "warning")
  ) {
    classification = "WRAP-PERF-CAVEAT";
  } else {
    classification = "WRAP-CLEAN";
  }

  return { classification, warnings };
}
