/**
 * GTT Loader
 *
 * Loads user-provided values into Oracle Global Temporary Tables.
 * Supports TEXT, NUMBER, and DATE types.
 * Batches inserts (500 rows per batch) for performance.
 */

import type oracledb from "oracledb";

const BATCH_SIZE = 500;

type InputDataType = "TEXT" | "NUMBER" | "DATE";

/** Maps DataX type to GTT table name */
function gttTable(dataType: InputDataType): string {
  switch (dataType) {
    case "TEXT":    return "DX_TMP_TEXT";
    case "NUMBER":  return "DX_TMP_NUMBER";
    case "DATE":    return "DX_TMP_DATE";
  }
}

/**
 * Parse a raw text block into individual values.
 * Handles newline, comma, semicolon, and tab separators.
 * Trims whitespace, ignores empty lines.
 */
export function parseInputText(raw: string): string[] {
  return raw
    .split(/[\n\r;, \t]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Coerce a string value to the target type.
 * Returns null if the value cannot be coerced.
 */
export function coerceValue(raw: string, dataType: InputDataType): string | number | Date | null {
  if (raw === "" || raw === null || raw === undefined) return null;

  switch (dataType) {
    case "TEXT":
      return raw;
    case "NUMBER": {
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }
    case "DATE": {
      const d = new Date(raw);
      return Number.isFinite(d.getTime()) ? d : null;
    }
  }
}

export interface LoadResult {
  totalParsed: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  invalidSamples: string[];
}

/**
 * Load values into the appropriate GTT table for the current session.
 *
 * Returns a LoadResult summarizing what happened.
 */
export async function loadValues(
  conn: oracledb.Connection,
  sessionId: string,
  rawValues: string[],
  dataType: InputDataType,
  maxValues: number
): Promise<LoadResult> {
  const table = gttTable(dataType);

  // Coerce and deduplicate
  const seen = new Set<string>();
  const valid: unknown[] = [];
  const invalid: string[] = [];
  let duplicateCount = 0;

  for (const raw of rawValues) {
    if (valid.length + invalid.length >= maxValues) break;

    const coerced = coerceValue(raw, dataType);
    if (coerced === null) {
      invalid.push(raw);
      continue;
    }

    // Dedup key: string representation
    const key = String(coerced);
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    valid.push(coerced);
  }

  // Batch insert using executeMany
  if (valid.length > 0) {
    for (let i = 0; i < valid.length; i += BATCH_SIZE) {
      const batch = valid.slice(i, i + BATCH_SIZE);
      const rows = batch.map((v) => [sessionId, v]);
      await conn.executeMany(
        `INSERT INTO ${table} (SESSION_ID, VAL) VALUES (:1, :2)`,
        rows,
        { autoCommit: false }
      );
    }
  }

  return {
    totalParsed: rawValues.length,
    validCount: valid.length,
    invalidCount: invalid.length,
    duplicateCount,
    invalidSamples: invalid.slice(0, 5),
  };
}

/**
 * Truncate GTT data for the current session.
 * Called after execution completes.
 */
export async function truncateSessionData(
  conn: oracledb.Connection,
  sessionId: string
): Promise<void> {
  const tables = ["DX_TMP_TEXT", "DX_TMP_NUMBER", "DX_TMP_DATE"] as const;
  for (const table of tables) {
    await conn.execute(
      `DELETE FROM ${table} WHERE SESSION_ID = :1`,
      [sessionId]
    );
  }
}
