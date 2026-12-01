/**
 * Visual Report Service
 *
 * Handles the Visual Builder Mode workflow:
 *  1. Admin selects data sources, joins, columns, filter fields, parameters
 *  2. Frontend sends VisualDefinition JSON
 *  3. Backend validates the definition, generates SQL, and persists metadata
 *  4. Version is saved as a DRAFT with visual definition + generated SQL
 *  5. Standard publish flow applies (DRAFT → TESTING → PUBLISHED)
 */

import type oracledb from "oracledb";
import * as reportVersionRepo from "../repositories/reportVersionRepo.js";
import * as reportColumnRepo from "../repositories/reportColumnRepo.js";
import * as reportFilterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import * as reportParameterRepo from "../repositories/reportParameterRepo.js";
import { validateVisualDef, crossValidate, type VisualDefinition } from "../domain/visual/schema.js";
import { buildVisualQuery, buildVisualPreview } from "../domain/visual/queryBuilder.js";
import { validationError } from "../domain/errors/AppError.js";
import crypto from "crypto";

// ---------- Types ----------

export interface SaveVisualDefInput {
  reportId: number;
  visualDef: unknown;
  versionId?: number; // If updating existing draft
}

export interface PreviewVisualInput {
  visualDef: unknown;
}

// ---------- Save visual definition ----------

/**
 * Validate a visual definition, generate SQL from it, and persist to a draft version.
 */
export async function saveVisualDefinition(
  conn: oracledb.Connection,
  input: SaveVisualDefInput
): Promise<{ versionId: number; sqlHash: string; sql: string }> {
  // 1. Validate the visual definition schema
  const validation = validateVisualDef(input.visualDef);
  if (!validation.valid) {
    const messages = validation.errors.map((e) => `${e.path}: ${e.message}`);
    throw validationError(messages.join("; "));
  }

  const def = validation.definition!;

  // 2. Cross-validate
  const crossErrors = crossValidate(def);
  if (crossErrors.length > 0) {
    const messages = crossErrors.map((e) => `${e.path}: ${e.message}`);
    throw validationError(messages.join("; "));
  }

  // 3. Generate SQL from the visual definition
  const output = buildVisualQuery(def);

  // 4. Compute hash
  const sqlHash = crypto.createHash("sha256").update(output.sql).digest("hex");

  // 5. Store to version
  const defJson = JSON.stringify(input.visualDef);
  let targetVersionId = input.versionId;

  if (targetVersionId) {
    const version = await reportVersionRepo.findById(conn, targetVersionId);
    if (!version || version.status === "PUBLISHED" || version.status === "SUPERSEDED" || version.status === "ARCHIVED") {
      targetVersionId = undefined;
    }
  }

  if (targetVersionId) {
    // Update existing draft
    await conn.execute(
      `UPDATE REPORT_VERSIONS
       SET VISUAL_DEFINITION_JSON = :1,
           SQL_TEXT = :2,
           SQL_MODE = 'PLACEHOLDER',
           DEFINITION_HASH = :3,
           REPORT_MODE = 'VISUAL',
           UPDATED_AT = SYSTIMESTAMP,
           UPDATED_BY = :4
       WHERE VERSION_ID = :5`,
      [defJson, output.sql, sqlHash, "system", targetVersionId]
    );
  } else {
    // Create new draft version
    const versionNumber = await reportVersionRepo.getNextVersionNumber(conn, input.reportId);
    await reportVersionRepo.insert(conn, {
      reportId: input.reportId,
      versionNumber,
      status: "DRAFT",
      reportMode: "VISUAL",
      sqlMode: "PLACEHOLDER",
      sqlText: output.sql,
      visualDefinitionJson: defJson,
      definitionHash: sqlHash,
      createdBy: "system",
    });
  }

  // 6. Get the version ID (either from input or newly created)
  const versionId = targetVersionId ?? (await findLatestDraftVersionId(conn, input.reportId));
  if (!versionId) {
    throw new Error("Failed to retrieve version ID after save");
  }

  // 7. Persist columns
  await reportColumnRepo.replaceByVersionId(conn, versionId, output.columns);

  // 8. Persist filter fields (always replace to clean up stale entries)
  await reportFilterFieldRepo.replaceByVersionId(conn, versionId, output.filterFields);

  // 9. Persist parameters (always replace to clean up stale entries)
  await reportParameterRepo.replaceByVersionId(conn, versionId, output.parameters);

  return { versionId, sqlHash, sql: output.sql };
}

// ---------- Preview ----------

/**
 * Generate a preview SQL from a visual definition without persisting.
 */
export function previewVisualDefinition(
  def: unknown
): { sql: string; columns: VisualDefinition["columns"]; valid: boolean; errors: string[] } {
  const validation = validateVisualDef(def);
  if (!validation.valid) {
    return {
      sql: "",
      columns: [],
      valid: false,
      errors: validation.errors.map((e) => `${e.path}: ${e.message}`),
    };
  }

  const crossErrors = crossValidate(validation.definition!);
  if (crossErrors.length > 0) {
    return {
      sql: "",
      columns: validation.definition!.columns,
      valid: false,
      errors: crossErrors.map((e) => `${e.path}: ${e.message}`),
    };
  }

  try {
    const output = buildVisualPreview(validation.definition!);
    return {
      sql: output.sql,
      columns: validation.definition!.columns,
      valid: true,
      errors: [],
    };
  } catch (err: any) {
    return {
      sql: "",
      columns: validation.definition!.columns,
      valid: false,
      errors: [err.message || String(err)],
    };
  }
}

// ---------- Helpers ----------

async function findLatestDraftVersionId(
  conn: oracledb.Connection,
  reportId: number
): Promise<number | null> {
  const result = await conn.execute<{ VERSION_ID: number }>(
    `SELECT VERSION_ID FROM REPORT_VERSIONS
     WHERE REPORT_ID = :1 AND STATUS IN ('DRAFT', 'TESTING')
     ORDER BY VERSION_NUMBER DESC`,
    [reportId]
  );
  return result.rows?.[0]?.VERSION_ID ?? null;
}
