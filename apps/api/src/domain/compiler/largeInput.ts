/**
 * Large Input Compiler
 *
 * Generates SQL fragments for large input sets using GTT semi-joins.
 *
 * IN (large)  →  EXISTS (SELECT 1 FROM DX_TMP_<type> g WHERE g.SESSION_ID = :sid AND g.VAL = expr)
 * NOT IN (large)  →  NOT EXISTS (SELECT 1 FROM DX_TMP_<type> g WHERE g.SESSION_ID = :sid AND g.VAL = expr)
 *
 * The session ID bind parameter is injected at execution time — the GTT
 * is session-scoped so each connection only sees its own rows.
 */

import type { InputDataType } from "./filters.js";
import { BindMap } from "./binds.js";

const BIND_SESSION_ID = "dx_large_session_id";

export type LargeInputMode = "INCLUDE" | "EXCLUDE";

export interface LargeInputSpec {
  /** Column expression (from filter field metadata) */
  columnExpr: string;
  /** Data type → determines which GTT table */
  dataType: InputDataType;
  /** INCLUDE = semi-join (IN), EXCLUDE = anti-join (NOT IN) */
  mode: LargeInputMode;
}

/**
 * Build the SQL fragment for a large input condition.
 *
 * @param spec       The large input specification
 * @param binds      BindMap to register the session ID bind
 * @returns SQL fragment for use in a WHERE clause
 */
export function buildLargeInputFragment(
  spec: LargeInputSpec,
  binds: BindMap
): string {
  const table = gttTable(spec.dataType);
  const notPrefix = spec.mode === "EXCLUDE" ? "NOT " : "";

  // Register the session ID bind (same name for all large input conditions in a query)
  // The value will be set at execution time from the ExecutionSession.
  // We only register once — multiple large input filters share the same session bind.
  binds.add(BIND_SESSION_ID, "__PLACEHOLDER__");

  return `${notPrefix}EXISTS (SELECT 1 FROM ${table} "DX_LI" WHERE "DX_LI".SESSION_ID = :${BIND_SESSION_ID} AND "DX_LI".VAL = ${spec.columnExpr})`;
}

/**
 * Get the bind parameter name used for the large input session ID.
 * Callers need this to set the actual session ID value at execution time.
 */
export function largeInputSessionBindName(): string {
  return BIND_SESSION_ID;
}

function gttTable(dataType: InputDataType): string {
  if (dataType === "TEXT")   return "DX_TMP_TEXT";
  if (dataType === "NUMBER") return "DX_TMP_NUMBER";
  return "DX_TMP_DATE";
}
