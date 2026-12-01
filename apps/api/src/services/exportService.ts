/**
 * Export Service
 *
 * Streams a query result as a typed-cell XLSX workbook.
 * Uses ExcelJS writeToBuffer (batched) for memory safety.
 *
 * Flow:
 *   1. Compile the query (same as execute, offset=0, limit=MAX_ROWS_EXPORT)
 *   2. Execute the query on the given connection
 *   3. Map each row to typed Excel cells (NUMBER, DATE, TEXT)
 *   4. Write to buffer and return
 *
 * NOTE: CLOB columns are materialized to strings before writing.
 */

import type oracledb from "oracledb";
import ExcelJS from "exceljs";
import * as reportRepo from "../repositories/reportRepo.js";
import * as versionRepo from "../repositories/reportVersionRepo.js";
import * as columnRepo from "../repositories/reportColumnRepo.js";
import * as filterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import { compile, type CompileInput } from "../domain/compiler/index.js";
import { pruneTree, authorizeTree, type FilterNode } from "../domain/compiler/filterTree.js";
import type { SortSpec } from "../domain/compiler/sort.js";
import { materializeClobsMany } from "../oracle/utils.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { createRateLimiter } from "../utils/rateLimit.js";
import { expandMultiValueBinds } from "../domain/compiler/multiValueParams.js";
import { pruneBinds, authorizeReportAccess } from "./executionService.js";
import { generateInputFile, saveOutputBuffer, deleteAuditFiles } from "./auditFileService.js";
import { emitSuccess } from "./auditService.js";

export interface ExportInput {
  reportId: number;
  versionId: number;
  userId: number;
  /** Username of the exporting user (for audit file naming) */
  username?: string;
  parameters?: Record<string, unknown>;
  filterTree?: FilterNode | null;
  sorts?: SortSpec[];
  selectedColumns?: string[];
  replaceAuditFiles?: {
    inputFileName: string;
    outputFileName: string;
    dateFolder: string;
  };
}

export interface ExportResult {
  buffer: Buffer;
  rowCount: number;
  reportName: string;
}

// ---------- CLOB fields to auto-materialize ----------
const CLOB_FIELDS = [
  "PARAMETER_SNAPSHOT", "ERROR_MESSAGE", "SQL_TEXT",
  "ADMIN_BASE_FILTER_JSON", "VISUAL_DEFINITION_JSON",
  "STATIC_VALUES_JSON", "DEFAULT_SORT_JSON",
  "VALIDATION_RULES_JSON", "SQL_DEFINITION_HASH",
];

// ---------- Rate limit (10/min/user for export) ----------

const exportRateLimiter = createRateLimiter(env.RATE_LIMIT_EXPORT_PER_MIN, 60_000);

function checkExportRateLimit(userId: number): { allowed: boolean; retryAfterMs?: number } {
  return exportRateLimiter.check(String(userId));
}

// ---------- Export ----------

export async function exportReport(
  conn: oracledb.Connection,
  input: ExportInput
): Promise<ExportResult> {
  const {
    reportId,
    versionId,
    userId,
    username: inputUsername,
    parameters = {},
    filterTree: rawFilterTree,
    sorts,
    selectedColumns,
    replaceAuditFiles,
  } = input;

  // Rate limit
  const rl = checkExportRateLimit(userId);
  if (!rl.allowed) {
    throw Object.assign(new Error("Export rate limit exceeded"), {
      code: "RATE_LIMITED",
      retryAfterMs: rl.retryAfterMs,
    });
  }

  // Load the published version
  const version = await versionRepo.findById(conn, versionId);
  if (!version) throw new Error("Version not found");
  if (version.status !== "PUBLISHED") throw new Error("Report is not published");

  const sql = version.sqlText;
  if (!sql) throw new Error("No SQL defined for this version");

  // Load metadata & enforce per-report RBAC and column restrictions
  const rawColumns = await columnRepo.findByVersionId(conn, versionId);
  const columns = await authorizeReportAccess(conn, reportId, userId, "canExport", rawColumns);
  const filterFields = await filterFieldRepo.findByVersionId(conn, versionId);

  const compilerFilterFields = filterFields.map((f) => ({
    fieldKey: f.fieldKey,
    expression: f.expression,
    dataxDataType: f.dataxDataType,
    isCaseInsensitive: f.isCaseInsensitive,
    isLargeInputEnabled: f.isLargeInputEnabled,
  }));

  // Prune and authorize filter tree
  const filterTree = rawFilterTree
    ? authorizeTree(pruneTree(rawFilterTree), new Set(filterFields.map((f) => f.fieldKey)))
    : null;

  // Load parameter metadata for multi-value expansion
  const parameterRepo = await import("../repositories/reportParameterRepo.js");
  const paramMeta = await parameterRepo.findByVersionId(conn, versionId);
  const multiValueParams = paramMeta
    .filter((p) => p.isMultiValue)
    .map((p) => ({ paramName: p.paramName, isMultiValue: true, dataxDataType: p.dataxDataType }));

  let adminSql = sql;

  // If report mode is VISUAL, automatically inject parameter filters based on name matching
  if (version.reportMode === "VISUAL") {
    const conditions: string[] = [];
    for (const pm of paramMeta) {
      const paramValue = parameters[pm.paramName];
      if (paramValue !== undefined && paramValue !== null && paramValue !== "") {
        const cleanName = pm.paramName.replace(/^P_/, "").toUpperCase();
        
        const findCol = (nameToCheck: string) => {
          return columns.find((c) => {
            if (c.resultAlias && c.resultAlias.toUpperCase() === nameToCheck) return true;
            if (c.columnKey && c.columnKey.toUpperCase() === nameToCheck) return true;
            if (c.sourceExpression) {
              const parts = c.sourceExpression.split(".");
              const colName = parts[parts.length - 1]?.replace(/"/g, "")?.toUpperCase();
              if (colName === nameToCheck) return true;
            }
            return false;
          });
        };

        let matchingCol = findCol(cleanName);
        if (!matchingCol && cleanName.endsWith("S")) {
          const singularName = cleanName.slice(0, -1);
          matchingCol = findCol(singularName);
        }

        if (matchingCol && matchingCol.sourceExpression) {
          const qualifiedCol = matchingCol.sourceExpression;
          if (pm.isMultiValue) {
            conditions.push(`${qualifiedCol} IN (:${pm.paramName})`);
          } else {
            conditions.push(`${qualifiedCol} = :${pm.paramName}`);
          }
        }
      }
    }
    if (conditions.length > 0) {
      const fragment = `${conditions.map(c => `AND ${c}`).join(" ")}`;
      if (adminSql.includes("/* DATAZEN_FILTERS */")) {
        adminSql = adminSql.replace("/* DATAZEN_FILTERS */", `${fragment} /* DATAZEN_FILTERS */`);
      } else if (adminSql.includes("/* DATAX_FILTERS */")) {
        adminSql = adminSql.replace("/* DATAX_FILTERS */", `${fragment} /* DATAX_FILTERS */`);
      }
    }
  }

  // Expand multi-value parameters in SQL
  const paramsCopy = { ...parameters };
  let mvExpandedBinds: Record<string, unknown> = {};
  if (multiValueParams.length > 0) {
    const expanded = await expandMultiValueBinds(conn, adminSql, paramsCopy, multiValueParams, "export-" + Date.now());
    adminSql = expanded.sql;
    mvExpandedBinds = expanded.binds;
  }

  // Compile — use page=1, pageSize=MAX_ROWS_EXPORT to get all rows
  const compileInput: CompileInput = {
    adminSql,
    filterMode: (version.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
    columns: columns.map((c) => ({
      resultAlias: c.resultAlias,
      isSelectable: c.isSelectable,
      isDefaultOutput: c.isDefaultOutput,
      dataxDataType: c.dataxDataType,
    })),
    filterFields: compilerFilterFields,
    filterTree,
    sorts,
    selectedColumns,
    adminBinds: { ...paramsCopy, ...mvExpandedBinds },
    page: 1,
    pageSize: env.MAX_ROWS_EXPORT,
    maxLimit: env.MAX_ROWS_EXPORT,
  };

  const compiled = compile(compileInput);

  // Prune unused binds to avoid Oracle errors (e.g. NJS-098)
  const prunedDataBinds = pruneBinds(compiled.sql, compiled.bindParams);

  // Execute the query
  const startTime = Date.now();
  const result = await conn.execute(
    compiled.sql,
    prunedDataBinds as unknown as unknown[]
  );
  const elapsedMs = Date.now() - startTime;

  // Get column metadata for display labels
  const displayLabelMap = new Map<string, string>();
  const dataTypeMap = new Map<string, string>();
  for (const c of columns) {
    displayLabelMap.set(c.resultAlias, c.displayLabel);
    dataTypeMap.set(c.resultAlias, c.dataxDataType);
  }

  const resultColumns = (result.metaData ?? []).map((m) => ({
    name: String(m.name ?? ""),
    dbType: String((m as Record<string, unknown>).dbTypeName ?? ""),
  }));

  let rows = (result.rows ?? []) as Record<string, unknown>[];
  const rowCount = rows.length;

  if (rowCount >= env.MAX_ROWS_EXPORT) {
    logger.warn({ reportId, rowCount, maxRows: env.MAX_ROWS_EXPORT }, "Export hit MAX_ROWS_EXPORT limit");
  }

  // Materialize CLOBs
  rows = await materializeClobsMany(rows, CLOB_FIELDS);

  // Build the XLSX workbook
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "DataZen";
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet("Export", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  // Set column headers and widths
  const headerRow = worksheet.getRow(1);
  worksheet.columns = resultColumns.map((col) => {
    const label = displayLabelMap.get(col.name) ?? col.name;
    const dt = dataTypeMap.get(col.name);
    let w = Math.max(label.length + 2, 12);
    if (dt === "NUMBER") w = Math.max(w, 14);
    if (dt === "DATE" || dt === "TIMESTAMP") w = Math.max(w, 20);
    return { header: label, key: col.name, width: w };
  });

  // Style header row
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, size: 11 };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8EDF2" },
    };
    cell.border = {
      bottom: { style: "thin" as const, color: { argb: "FFD0D5DD" } },
    };
  });

  // Add data rows
  for (const row of rows) {
    const excelRow: Record<string, unknown> = {};
    for (const col of resultColumns) {
      const val = row[col.name];
      const dt = dataTypeMap.get(col.name);
      excelRow[col.name] = mapCellValue(val, dt);
    }
    worksheet.addRow(excelRow);
  }
  rows.length = 0; // Release row references before buffering workbook

  // Write to buffer (sharedStrings: false for memory efficiency)
  const buffer = (await workbook.xlsx.writeBuffer()) as unknown as Buffer;

  // Get report name from the report (version doesn't have it)
  const reportRow = await reportRepo.findById(conn, reportId);
  const reportName = reportRow?.reportName ?? `report_${reportId}`;
  const reportCode = reportRow?.reportCode ?? `RPT${reportId}`;
  const auditUsername = inputUsername ?? `user_${userId}`;
  logger.info({ rowCount, elapsedMs, bytes: buffer.length }, "Export complete");

  // Generate audit trail files — reuse the same buffer (no duplicate query)
  try {
    if (replaceAuditFiles) {
      await deleteAuditFiles(
        replaceAuditFiles.dateFolder,
        replaceAuditFiles.inputFileName,
        replaceAuditFiles.outputFileName
      ).catch(() => {});
    }

    const inputResult = await generateInputFile({
      username: auditUsername,
      reportCode,
      parameters,
      metadata: {
        exportType: "FULL_DATASET",
        filterTree: rawFilterTree ?? undefined,
        sorts: sorts ?? undefined,
        selectedColumns: selectedColumns ?? undefined,
        rowCount,
        elapsedMs,
      },
    });

    const outputResult = await saveOutputBuffer(auditUsername, reportCode, buffer);

    // Emit audit event for the export
    await emitSuccess(conn, {
      eventCategory: "REPORT_EXECUTION",
      eventType: "EXPORT",
      actorUserId: userId,
      actorUsername: auditUsername,
      targetType: "REPORT",
      targetId: String(reportId),
      targetLabel: reportName,
      detailJson: {
        rowCount,
        elapsedMs,
        bytes: buffer.length,
        inputFileName: inputResult.fileName,
        outputFileName: outputResult.fileName,
        auditDateFolder: inputResult.dateFolder,
      },
    }).catch(() => {});
  } catch {
    // Audit file generation should never block the export
  }

  return { buffer, rowCount, reportName };
}

// ---------- Cell value mapper ----------

function mapCellValue(val: unknown, dataType?: string): string | number | Date | null {
  if (val === null || val === undefined) return null;

  // Lob object — should have been materialized but fallback
  if (typeof val === "object" && typeof (val as Record<string, unknown>).getData === "function") {
    return "[LOB]";
  }

  switch (dataType) {
    case "NUMBER": {
      if (typeof val === "number") return val;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    }
    case "DATE":
    case "TIMESTAMP": {
      if (val instanceof Date) return val;
      if (typeof val === "string" || typeof val === "number") {
        const d = new Date(val);
        return Number.isFinite(d.getTime()) ? d : null;
      }
      return null;
    }
    default: {
      // TEXT, CLOB, etc — return as string
      return String(val);
    }
  }
}
