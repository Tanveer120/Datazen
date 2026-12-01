/**
 * SQL Report Service
 *
 * Handles the Existing SQL Report Mode workflow:
 *  1. Admin pastes SQL into a draft version
 *  2. Describe run discovers columns, filter fields, parameters
 *  3. Admin reviews and modifies discovered metadata
 *  4. Draft is saved, tested, and published
 */

import type oracledb from "oracledb";
import * as reportVersionRepo from "../repositories/reportVersionRepo.js";
import * as reportColumnRepo from "../repositories/reportColumnRepo.js";
import * as reportFilterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import * as reportParameterRepo from "../repositories/reportParameterRepo.js";
import { validateSql } from "../domain/sql/validator.js";
import { validateTrustedExpression } from "../domain/sql/trustedExpression.js";
import { validationError } from "../domain/errors/AppError.js";
import { describeQuery, type DescribeColumn, type DescribeResult } from "./describeService.js";

// ---------- Types ----------

export interface SaveDraftInput {
  reportId: number;
  sql: string;
  filterMode: "WRAP" | "PLACEHOLDER";
  versionId?: number; // If updating existing draft
}

export interface ApplyDescribeInput {
  versionId: number;
  columns: DescribeColumn[];
  bindNames: string[];
  sql?: string;
}

export interface SaveColumnsInput {
  versionId: number;
  columns: {
    columnKey: string;
    resultAlias: string;
    sourceExpression: string;
    displayLabel: string;
    dataxDataType: string;
    isSelectable?: boolean;
    isDefaultOutput?: boolean;
    isSortable?: boolean;
    displayOrder: number;
    formatMask?: string;
    isSensitive?: boolean;
  }[];
}

export interface SaveFilterFieldsInput {
  versionId: number;
  filterFields: {
    fieldKey: string;
    displayLabel: string;
    expression: string;
    dataxDataType: string;
    isCaseInsensitive?: boolean;
    isRequired?: boolean;
    defaultValue?: string;
    displayOrder: number;
    operators: string[];
  }[];
}

export interface SaveParametersInput {
  versionId: number;
  parameters: {
    paramName: string;
    displayLabel: string;
    dataxDataType: string;
    isRequired?: boolean;
    defaultValue?: string;
    defaultExpression?: string;
    uiControl?: string;
    displayOrder: number;
    validationPattern?: string;
    validationMessage?: string;
    isSensitive?: boolean;
  }[];
}

// ---------- Draft management ----------

/**
 * Save or update the SQL text on a draft version.
 * Does NOT run describe — just stores the raw SQL.
 */
export async function saveDraftSql(
  conn: oracledb.Connection,
  input: SaveDraftInput
): Promise<{ versionId: number; sqlHash: string }> {
  // Validate the SQL first
  const validation = validateSql(input.sql);
  if (!validation.valid) {
    const errors = validation.messages
      .filter((m) => m.severity === "error")
      .map((m) => m.message);
    throw validationError(errors.join("; "));
  }

  // Compute SQL hash
  const crypto = await import("crypto");
  const sqlHash = crypto.createHash("sha256").update(validation.cleaned).digest("hex");

  // Store SQL on the version's SQL_TEXT column and metadata in definition hash
  await conn.execute(
    `UPDATE REPORT_VERSIONS
     SET SQL_TEXT = :1,
         SQL_MODE = :2,
         DEFINITION_HASH = :3,
         UPDATED_AT = SYSTIMESTAMP,
         UPDATED_BY = :4
     WHERE VERSION_ID = :5`,
    [validation.cleaned, input.filterMode, sqlHash, "system", input.versionId]
  );

  return { versionId: input.versionId!, sqlHash };
}

/**
 * Run describe on a version's SQL and return the results.
 * Does NOT persist anything — just returns what the describe found.
 */
export async function runDescribe(
  conn: oracledb.Connection,
  versionId: number
): Promise<DescribeResult> {
  // Load the version to get its SQL
  const version = await reportVersionRepo.findById(conn, versionId);
  if (!version) {
    throw new Error("Version not found");
  }

  const sql = version.sqlText;

  if (!sql) {
    throw new Error("No SQL found in version definition");
  }

  // Run describe
  const result = await describeQuery(sql);
  return result;
}

/**
 * Persist describe results to a draft version.
 * Replaces all columns, filter fields, and parameters.
 */
export async function applyDescribeResults(
  conn: oracledb.Connection,
  input: ApplyDescribeInput
): Promise<void> {
  const { versionId, columns, bindNames } = input;

  // Generate columns from describe results
  const columnInputs = columns.map((col, idx) => ({
    columnKey: col.resultAlias.toLowerCase(),
    resultAlias: col.resultAlias,
    sourceExpression: col.isExpression ? col.oracleName : `"DX_BASE"."${col.oracleName}"`,
    displayLabel: col.displayLabel,
    dataxDataType: col.dataxDataType,
    isSelectable: true,
    isDefaultOutput: true,
    isSortable: col.dataxDataType !== "CLOB",
    displayOrder: idx + 1,
  }));

  // Replace columns
  await reportColumnRepo.replaceByVersionId(conn, versionId, columnInputs);

  // Detect which binds appear in IN (...) clauses → these become multi-value parameters
  const sqlUpper = (input.sql ?? "").toUpperCase();
  const inClauseBinds = new Set<string>();
  for (const name of bindNames) {
    // Match patterns like: IN (:name) or IN (:name, ...) or NOT IN (:name)
    const inPattern = new RegExp(`(?:NOT\\s+)?IN\\s*\\(\\s*:${name}\\b`, "i");
    if (inPattern.test(sqlUpper)) {
      inClauseBinds.add(name.toLowerCase());
    }
  }

  // Generate single-value parameters from the remaining bind names
  const singleValueBinds = bindNames.filter(
    (name) => !inClauseBinds.has(name.toLowerCase()) &&
      (!name.toLowerCase().startsWith("dx_"))
  );

  const multiParamInputs = bindNames
    .filter((name) => inClauseBinds.has(name.toLowerCase()))
    .map((name, idx) => ({
      paramName: name,
      displayLabel: name.replace(/^P_/i, "").replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()),
      dataxDataType: "TEXT" as string,
      isRequired: true,
      isMultiValue: true,
      uiControl: "TEXT" as string,
      displayOrder: idx + 1,
    }));

  const singleParamInputs = singleValueBinds.map((name, idx) => ({
    paramName: name,
    displayLabel: name.replace(/^P_/i, "").replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()),
    dataxDataType: "TEXT" as string,
    isRequired: true,
    isMultiValue: false,
    uiControl: "TEXT" as string,
    displayOrder: multiParamInputs.length + idx + 1,
  }));

  const paramInputs = [...multiParamInputs, ...singleParamInputs];

  if (paramInputs.length > 0) {
    await reportParameterRepo.replaceByVersionId(conn, versionId, paramInputs);
  } else {
    await reportParameterRepo.replaceByVersionId(conn, versionId, []);
  }

  // We no longer automatically map binds to Filter Fields. 
  // Filter Fields are for dynamic column-based filtering, not explicit binds.
  await reportFilterFieldRepo.replaceByVersionId(conn, versionId, []);
}

/**
 * Save manually configured columns to a draft version.
 */
export async function saveColumns(
  conn: oracledb.Connection,
  input: SaveColumnsInput
): Promise<void> {
  await reportColumnRepo.replaceByVersionId(conn, input.versionId, input.columns);
}

/**
 * Save manually configured filter fields to a draft version.
 */
export async function saveFilterFields(
  conn: oracledb.Connection,
  input: SaveFilterFieldsInput
): Promise<void> {
  // Validate filter expressions to block DML/DDL/subqueries
  for (const f of input.filterFields) {
    const valResult = validateTrustedExpression(f.expression);
    if (!valResult.valid) {
      throw validationError(`Invalid filter expression for field "${f.fieldKey}": ${valResult.errors.join(", ")}`);
    }
  }

  // Convert to repo format
  const fields = input.filterFields.map((f) => ({
    fieldKey: f.fieldKey,
    displayLabel: f.displayLabel,
    expression: f.expression,
    dataxDataType: f.dataxDataType,
    isCaseInsensitive: f.isCaseInsensitive ?? true,
    isRequired: f.isRequired ?? false,
    defaultValue: f.defaultValue,
    displayOrder: f.displayOrder,
    operators: f.operators,
  }));
  await reportFilterFieldRepo.replaceByVersionId(conn, input.versionId, fields);
}

/**
 * Save manually configured parameters to a draft version.
 */
export async function saveParameters(
  conn: oracledb.Connection,
  input: SaveParametersInput
): Promise<void> {
  await reportParameterRepo.replaceByVersionId(conn, input.versionId, input.parameters);
}
