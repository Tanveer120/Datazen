/**
 * Describe Run Service
 *
 * Executes a "describe" run against an admin-provided SQL query.
 * This produces column metadata without returning any data rows.
 *
 * Flow:
 *  1. Validate the SQL (reuse validateSql)
 *  2. Extract bind names
 *  3. Probe with NULL binds
 *  4. Wrap: SELECT * FROM ( <sql> ) WHERE 1=0
 *  5. Execute and read ALL_TAB_COLUMNS metadata
 *  6. Map Oracle types to DataZen types
 *  7. Detect duplicate / expression column names
 *  8. Return structured describe result
 */

import oracledb from "oracledb";
import { validateSql, type ValidationResult } from "../domain/sql/validator.js";
import { classifyWrappability, type WrappabilityResult } from "../domain/sql/wrappability.js";
import { getConnection } from "../oracle/pool.js";
import { createRateLimiter } from "../utils/rateLimit.js";

// ---------- Types ----------

export type DataxDataType = "TEXT" | "NUMBER" | "DATE" | "CLOB";

export interface DescribeColumn {
  /** Raw column name from Oracle (may be an expression) */
  oracleName: string;
  /** Clean result alias for DataZen */
  resultAlias: string;
  /** Oracle data type */
  oracleDataType: string;
  /** Mapped DataZen data type */
  dataxDataType: DataxDataType;
  /** Whether the column is nullable */
  nullable: boolean;
  /** Whether the column appears to be an expression (not a simple column name) */
  isExpression: boolean;
  /** Display label derived from column name */
  displayLabel: string;
  /** Column order from Oracle */
  ordinalPosition: number;
}

export interface DescribeResult {
  /** Whether the describe run succeeded */
  success: boolean;
  /** Columns discovered */
  columns: DescribeColumn[];
  /** Validation result */
  validation: ValidationResult;
  /** Wrappability classification */
  wrappability: WrappabilityResult;
  /** Extracted bind names */
  bindNames: string[];
  /** Errors during describe execution */
  errors: string[];
  /** Warnings from the describe process */
  warnings: string[];
}

// ---------- Oracle type mapping ----------

const UNSUPPORTED_TYPES = new Set([
  "BLOB", "RAW", "LONG RAW", "OBJECT", "COLLECTION",
  "BFILE", "ROWID", "UROWID", "MLSLABEL",
]);

function mapOracleType(oracleType: string): DataxDataType {
  const t = oracleType.toUpperCase();
  if (t.startsWith("VARCHAR") || t.startsWith("CHAR") || t.startsWith("NVARCHAR")) return "TEXT";
  if (t.startsWith("NUMBER") || t === "FLOAT" || t === "BINARY_FLOAT" || t === "BINARY_DOUBLE" || t.includes("INTEGER")) return "NUMBER";
  if (t.startsWith("DATE") || t.startsWith("TIMESTAMP")) return "DATE";
  if (t === "CLOB" || t === "NCLOB") return "CLOB";
  return "TEXT";
}

function isUnsupportedType(oracleType: string): boolean {
  return UNSUPPORTED_TYPES.has(oracleType.toUpperCase());
}

// ---------- Expression detection ----------

/**
 * Heuristic to detect if a column name looks like an expression rather than
 * a simple column reference. Expressions typically contain operators, functions,
 * parentheses, or spaces.
 */
function isExpressionColumn(name: string): boolean {
  // Simple columns: letters, digits, underscores, $ only
  return !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

/**
 * Generate a clean result alias from an oracle column name.
 * - Simple columns: uppercase, spaces to underscores
 * - Expression columns: prefixed with EXPR_N
 */
function generateAlias(name: string, index: number): string {
  if (!isExpressionColumn(name)) {
    return name.toUpperCase().replace(/\s+/g, "_");
  }
  // For expressions, generate a clean alias
  return `EXPR_${index + 1}`;
}

// ---------- Bind probing ----------

// ---------- Main describe function ----------

export async function describeQuery(
  sql: string,
  conn?: oracledb.Connection
): Promise<DescribeResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const columns: DescribeColumn[] = [];

  // Step 1: Validate
  const validation = validateSql(sql);
  if (!validation.valid) {
    return {
      success: false,
      columns: [],
      validation,
      wrappability: { classification: "UNSUPPORTED", warnings: [] },
      bindNames: [],
      errors: validation.messages.filter((m) => m.severity === "error").map((m) => m.message),
      warnings: validation.messages.filter((m) => m.severity === "warning").map((m) => m.message),
    };
  }

  const bindNames = validation.bindNames;

  // Step 2: Wrappability classification
  const wrappability = classifyWrappability(validation.cleaned);
  warnings.push(...wrappability.warnings.map((w: { message: string }) => w.message));

  // Step 3: Build wrapped query
  const wrappedSql = buildWrappedQuery(validation.cleaned, bindNames);

  // Step 4: Execute describe run
  let localConn: oracledb.Connection | null = null;
  try {
    if (!conn) {
      localConn = await getConnection();
      conn = localConn;
    }

    // Build bind parameters for the wrapped query — NULL probes for all binds
    const bindParams: Record<string, unknown> = {};
    bindNames.forEach((name: string) => {
      bindParams[name] = null;
    });

    const result = await conn.execute(wrappedSql, bindParams as unknown as unknown[], {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });

    const metaData = result.metaData ?? [];
    if (metaData.length === 0) {
      errors.push("Describe run returned no column metadata");
      return {
        success: false,
        columns: [],
        validation,
        wrappability,
        bindNames,
        errors,
        warnings,
      };
    }

    // Check for duplicate column names
    const seenNames = new Map<string, number>();
    const duplicates: string[] = [];

    for (let i = 0; i < metaData.length; i++) {
      const meta = metaData[i]!;
      const oracleName = String(meta.name ?? `COL_${i}`);
      const occurrence = (seenNames.get(oracleName) ?? 0) + 1;
      seenNames.set(oracleName, occurrence);

      if (occurrence > 1) {
        duplicates.push(oracleName);
      }
    }

    if (duplicates.length > 0) {
      warnings.push(
        `Duplicate column names detected: ${[...new Set(duplicates)].join(", ")}. ` +
        `Add aliases in your SQL to ensure unique column names.`
      );
    }

    // Map columns
    for (let i = 0; i < metaData.length; i++) {
      const meta = metaData[i]!;
      const oracleName = String(meta.name ?? `COL_${i}`);
      const oracleType = String((meta as Record<string, unknown>).dbTypeName ?? "VARCHAR2");

      // Check for unsupported types
      if (isUnsupportedType(oracleType)) {
        warnings.push(
          `Column "${oracleName}" has unsupported type ${oracleType} — it will be excluded from results`
        );
        continue;
      }

      const dataxDataType = mapOracleType(oracleType);
      const isExpr = isExpressionColumn(oracleName);
      const resultAlias = generateAlias(oracleName, i);

      columns.push({
        oracleName,
        resultAlias,
        oracleDataType: oracleType,
        dataxDataType,
        nullable: true, // Cannot determine from WHERE 1=0 result
        isExpression: isExpr,
        displayLabel: resultAlias.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        ordinalPosition: i + 1,
      });

      if (isExpr) {
        warnings.push(
          `Column "${oracleName}" appears to be an expression — consider adding a SQL alias for clarity`
        );
      }
    }

    return {
      success: errors.length === 0,
      columns,
      validation,
      wrappability,
      bindNames,
      errors,
      warnings,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Extract useful Oracle error info
    const oraMatch = msg.match(/ORA-\d+/);
    const errorMsg = oraMatch
      ? `Oracle error during describe: ${msg.slice(0, 300)}`
      : `Describe execution failed: ${msg.slice(0, 300)}`;
    errors.push(errorMsg);

    return {
      success: false,
      columns: [],
      validation,
      wrappability,
      bindNames,
      errors,
      warnings,
    };
  } finally {
    if (localConn) {
      await localConn.close();
    }
  }
}

// ---------- Query building ----------

/**
 * Build the wrapped query: SELECT * FROM ( <sql> ) WHERE 1=0
 *
 * Bind parameters are passed through as-is — they appear in the inner query
 * and are bound at execution time.
 */
function buildWrappedQuery(cleanedSql: string, _bindNames: string[]): string {
  return `SELECT * FROM ( ${cleanedSql} ) WHERE 1 = 0`;
}

// ---------- Rate limiting ----------

const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 30; // 30 per minute per user
const describeRateLimiter = createRateLimiter(RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS);

export function checkDescribeRateLimit(userId: number): { allowed: boolean; retryAfterMs?: number } {
  return describeRateLimiter.check(`describe:${userId}`);
}
