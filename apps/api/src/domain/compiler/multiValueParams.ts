/**
 * Multi-Value Parameter Expansion
 *
 * Handles multi-value (comma-separated) bind parameters for SQL IN clauses.
 *
 * Small sets (≤ MAX_INLINE_IN_VALUES): rewrites :PARAM → (:PARAM_0, :PARAM_1, ...)
 * Large sets (> MAX_INLINE_IN_VALUES): loads into GTT, rewrites :PARAM → subquery
 */

import type oracledb from "oracledb";
import { loadValues } from "../../oracle/gtt.js";

export const MAX_INLINE_IN_VALUES = 1000;

export interface MultiValueParamMeta {
  paramName: string;
  isMultiValue: boolean;
  dataxDataType: string;
}

export interface ExpandResult {
  /** SQL with multi-value binds expanded */
  sql: string;
  /** Expanded bind params (keyed by :PARAM_0, :PARAM_1, etc.) */
  binds: Record<string, unknown>;
  /** Any GTT session IDs that need cleanup */
  gttSessionIds: string[];
}

/**
 * Expand multi-value parameters in SQL.
 *
 * For a parameter like :POLICY_NOS with value "POL1,POL2,POL3":
 * - Small: SQL becomes `IN (:POLICY_NOS_0, :POLICY_NOS_1, :POLICY_NOS_2)`
 * - Large: loads into GTT, SQL becomes `IN (SELECT VAL FROM DX_TMP_TEXT WHERE SESSION_ID = :dx_mv_SESSION_ID)`
 */
export async function expandMultiValueBinds(
  conn: oracledb.Connection,
  sql: string,
  parameters: Record<string, unknown>,
  paramMeta: MultiValueParamMeta[],
  sessionId: string
): Promise<ExpandResult> {
  const binds: Record<string, unknown> = {};
  const gttSessionIds: string[] = [];
  let expandedSql = sql;

  for (const meta of paramMeta) {
    if (!meta.isMultiValue) continue;

    const raw = parameters[meta.paramName];
    if (raw === undefined || raw === null || raw === "") continue;

    const rawStr = String(raw);
    const values = rawStr
      .split(/[\n\r;, \t]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);

    if (values.length === 0) continue;

    if (values.length <= MAX_INLINE_IN_VALUES) {
      // Inline expansion: :PARAM → (:PARAM_0, :PARAM_1, ...)
      const bindNames: string[] = [];
      for (let i = 0; i < values.length; i++) {
        const bindName = `${meta.paramName}_mv${i}`;
        bindNames.push(`:${bindName}`);
        binds[bindName] = coerceForType(values[i]!, meta.dataxDataType);
      }
      const inClause = bindNames.join(", ");
      expandedSql = expandedSql.replace(
        new RegExp(`:${meta.paramName}\\b`, "g"),
        inClause
      );
    } else {
      // GTT approach: load values into GTT, replace with subquery
      await loadValues(conn, sessionId, values, meta.dataxDataType as "TEXT" | "NUMBER" | "DATE", values.length);
      const gttTable = meta.dataxDataType === "NUMBER" ? "DX_TMP_NUMBER" : meta.dataxDataType === "DATE" ? "DX_TMP_DATE" : "DX_TMP_TEXT";
      const gttSessionBind = `dx_mv_session_${meta.paramName}`;
      expandedSql = expandedSql.replace(
        new RegExp(`:${meta.paramName}\\b`, "g"),
        `(SELECT VAL FROM ${gttTable} WHERE SESSION_ID = :${gttSessionBind})`
      );
      binds[gttSessionBind] = sessionId;
      gttSessionIds.push(sessionId);
    }

    // Remove original param from the parameters object so it doesn't get passed as a single-value bind
    delete parameters[meta.paramName];
  }

  return { sql: expandedSql, binds, gttSessionIds };
}

function coerceForType(val: string, dataType: string): string | number {
  if (dataType === "NUMBER") {
    const n = Number(val);
    return Number.isFinite(n) ? n : val;
  }
  return val;
}
