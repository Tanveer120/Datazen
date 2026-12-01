/**
 * Audit File Service
 *
 * Generates Input/Output Excel files for every report execution and export.
 * Files are organized in date-based subfolders: AUDIT_FILES_DIR/YYYY-MM-DD/
 *
 * Naming convention:
 *   Username_ReportCode_YYYYMMDD_HHmmss_Input.xlsx
 *   Username_ReportCode_YYYYMMDD_HHmmss_Output.xlsx
 */

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import ExcelJS from "exceljs";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

// ---------- Types ----------

export interface AuditInputFileOptions {
  username: string;
  reportCode: string;
  parameters: Record<string, unknown>;
  /** Optional extra metadata rows (e.g. filterTree summary, sorts) */
  metadata?: Record<string, unknown>;
}

export interface AuditOutputFileOptions {
  username: string;
  reportCode: string;
  columns: Array<{ name: string; dbType?: string }>;
  rows: Record<string, unknown>[];
}

export interface AuditFileResult {
  /** The date subfolder name (YYYY-MM-DD) */
  dateFolder: string;
  /** Just the file name (e.g. admin_RPT001_20260831_221500_Input.xlsx) */
  fileName: string;
  /** Full absolute path on disk */
  filePath: string;
}

export interface AuditFolderInfo {
  date: string;
  fileCount: number;
  totalSizeBytes: number;
}

// ---------- Helpers ----------

function sanitize(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9_\-]/g, "")
    .trim()
    .slice(0, 64);
}

function getTimestamp(): { dateFolder: string; fileTimestamp: string } {
  const now = new Date();
  const dateFolder = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const fileTimestamp =
    now.getFullYear().toString() +
    String(now.getMonth() + 1).padStart(2, "0") +
    String(now.getDate()).padStart(2, "0") +
    "_" +
    String(now.getHours()).padStart(2, "0") +
    String(now.getMinutes()).padStart(2, "0") +
    String(now.getSeconds()).padStart(2, "0");
  return { dateFolder, fileTimestamp };
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function buildFilePath(
  username: string,
  reportCode: string,
  suffix: "Input" | "Output"
): { dateFolder: string; fileName: string; filePath: string } {
  const { dateFolder, fileTimestamp } = getTimestamp();
  const safeName = sanitize(username);
  const safeCode = sanitize(reportCode);
  const fileName = `${safeName}_${safeCode}_${fileTimestamp}_${suffix}.xlsx`;

  const dir = path.resolve(env.AUDIT_FILES_DIR, dateFolder);
  ensureDir(dir);

  return {
    dateFolder,
    fileName,
    filePath: path.join(dir, fileName),
  };
}

// ---------- Generate Input File ----------

export async function generateInputFile(
  options: AuditInputFileOptions
): Promise<AuditFileResult> {
  const { username, reportCode, parameters, metadata } = options;
  const { dateFolder, fileName, filePath } = buildFilePath(username, reportCode, "Input");

  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "DataZen Audit";
    workbook.created = new Date();

    const ws = workbook.addWorksheet("Parameters", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    // Header
    ws.columns = [
      { header: "Parameter Name", key: "name", width: 30 },
      { header: "Value", key: "value", width: 50 },
    ];

    const headerRow = ws.getRow(1);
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

    // Execution metadata
    ws.addRow({ name: "Username", value: username });
    ws.addRow({ name: "Report Code", value: reportCode });
    ws.addRow({ name: "Timestamp", value: new Date().toISOString() });
    ws.addRow({ name: "---", value: "---" });

    // Parameter values
    for (const [key, val] of Object.entries(parameters)) {
      const displayVal =
        val === null || val === undefined
          ? ""
          : typeof val === "object"
          ? JSON.stringify(val)
          : String(val);
      ws.addRow({ name: key, value: displayVal });
    }

    // Optional extra metadata (filters, sorts, etc.)
    if (metadata && Object.keys(metadata).length > 0) {
      ws.addRow({ name: "---", value: "---" });
      for (const [key, val] of Object.entries(metadata)) {
        const displayVal =
          val === null || val === undefined
            ? ""
            : typeof val === "object"
            ? JSON.stringify(val)
            : String(val);
        ws.addRow({ name: key, value: displayVal });
      }
    }

    await workbook.xlsx.writeFile(filePath);
    logger.debug({ fileName, dateFolder }, "Audit input file created");

    return { dateFolder, fileName, filePath };
  } catch (err) {
    logger.error({ err, fileName }, "Failed to create audit input file");
    // Return the file info even if write failed — the audit event still records the intended filename
    return { dateFolder, fileName, filePath };
  }
}

// ---------- Generate Output File ----------

export async function generateOutputFile(
  options: AuditOutputFileOptions
): Promise<AuditFileResult> {
  const { username, reportCode, columns, rows } = options;
  const { dateFolder, fileName, filePath } = buildFilePath(username, reportCode, "Output");

  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "DataZen Audit";
    workbook.created = new Date();

    const ws = workbook.addWorksheet("Output", {
      views: [{ state: "frozen", ySplit: 1 }],
    });

    // Set up columns
    ws.columns = columns.map((col) => ({
      header: col.name,
      key: col.name,
      width: Math.max(col.name.length + 2, 14),
    }));

    // Style header
    const headerRow = ws.getRow(1);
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
      for (const col of columns) {
        const val = row[col.name];
        excelRow[col.name] =
          val === null || val === undefined
            ? null
            : typeof val === "object"
            ? JSON.stringify(val)
            : val;
      }
      ws.addRow(excelRow);
    }

    await workbook.xlsx.writeFile(filePath);
    logger.debug({ fileName, dateFolder, rowCount: rows.length }, "Audit output file created");

    return { dateFolder, fileName, filePath };
  } catch (err) {
    logger.error({ err, fileName }, "Failed to create audit output file");
    return { dateFolder, fileName, filePath };
  }
}

// ---------- Save Buffer as Output File ----------

/**
 * Save an already-built Excel buffer to the audit folder.
 * Used during export so the query doesn't run twice.
 */
export async function saveOutputBuffer(
  username: string,
  reportCode: string,
  buffer: Buffer
): Promise<AuditFileResult> {
  const { dateFolder, fileName, filePath } = buildFilePath(username, reportCode, "Output");

  try {
    await fsp.writeFile(filePath, buffer);
    logger.debug({ fileName, dateFolder }, "Audit output buffer saved");
    return { dateFolder, fileName, filePath };
  } catch (err) {
    logger.error({ err, fileName }, "Failed to save audit output buffer");
    return { dateFolder, fileName, filePath };
  }
}

// ---------- List Audit Folders ----------

export async function listAuditFolders(): Promise<AuditFolderInfo[]> {
  const rootDir = path.resolve(env.AUDIT_FILES_DIR);
  if (!fs.existsSync(rootDir)) return [];

  const entries = await fsp.readdir(rootDir, { withFileTypes: true });
  const folders: AuditFolderInfo[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    // Validate date folder format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.name)) continue;

    const folderPath = path.join(rootDir, entry.name);
    const files = await fsp.readdir(folderPath);

    let totalSizeBytes = 0;
    for (const file of files) {
      try {
        const stat = await fsp.stat(path.join(folderPath, file));
        totalSizeBytes += stat.size;
      } catch {
        // skip files we can't stat
      }
    }

    folders.push({
      date: entry.name,
      fileCount: files.length,
      totalSizeBytes,
    });
  }

  // Sort newest first
  folders.sort((a, b) => b.date.localeCompare(a.date));
  return folders;
}

// ---------- Cleanup Audit Folders ----------

export async function cleanupAuditFolders(dates: string[]): Promise<{ deleted: string[]; errors: string[] }> {
  const rootDir = path.resolve(env.AUDIT_FILES_DIR);
  const deleted: string[] = [];
  const errors: string[] = [];

  for (const date of dates) {
    // Validate format to prevent path traversal
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      errors.push(`Invalid date format: ${date}`);
      continue;
    }

    const folderPath = path.join(rootDir, date);
    if (!fs.existsSync(folderPath)) {
      errors.push(`Folder not found: ${date}`);
      continue;
    }

    try {
      await fsp.rm(folderPath, { recursive: true, force: true });
      deleted.push(date);
      logger.info({ date }, "Audit folder deleted");
    } catch (err) {
      logger.error({ err, date }, "Failed to delete audit folder");
      errors.push(`Failed to delete ${date}`);
    }
  }

  return { deleted, errors };
}

// ---------- Delete Specific Audit Files ----------

export async function deleteAuditFiles(dateFolder: string, inputFileName: string, outputFileName: string): Promise<void> {
  const rootDir = path.resolve(env.AUDIT_FILES_DIR);
  
  // Validate path to prevent traversal
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFolder)) return;
  
  const safeDelete = async (fileName: string) => {
    if (!fileName || fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) return;
    const filePath = path.join(rootDir, dateFolder, fileName);
    if (!filePath.startsWith(rootDir)) return;
    try {
      if (fs.existsSync(filePath)) {
        await fsp.rm(filePath, { force: true });
        logger.debug({ fileName, dateFolder }, "Audit file replaced/deleted");
      }
    } catch {
      // Ignore deletion errors on cleanup
    }
  };

  await Promise.all([
    safeDelete(inputFileName),
    safeDelete(outputFileName)
  ]);
}

// ---------- Resolve File for Download ----------

/**
 * Safely resolve an audit file path for download.
 * Returns the absolute path if valid, null if invalid or missing.
 */
export function resolveAuditFile(dateFolder: string, fileName: string): string | null {
  // Validate date folder format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFolder)) return null;

  // Validate filename (prevent path traversal)
  if (fileName.includes("..") || fileName.includes("/") || fileName.includes("\\")) return null;
  if (!fileName.endsWith(".xlsx")) return null;

  const rootDir = path.resolve(env.AUDIT_FILES_DIR);
  const filePath = path.join(rootDir, dateFolder, fileName);

  // Ensure resolved path is within the audit directory (defense in depth)
  if (!filePath.startsWith(rootDir)) return null;

  if (!fs.existsSync(filePath)) return null;

  return filePath;
}
