import type oracledb from "oracledb";
import { materializeClobs, materializeClobsMany } from "../oracle/utils.js";

export type VersionStatus = "DRAFT" | "TESTING" | "PUBLISHED" | "SUPERSEDED" | "ARCHIVED";
export type ReportMode = "VISUAL" | "SQL";
export type SqlMode = "WRAP" | "PLACEHOLDER";

const CLOB_FIELDS = [
  "SQL_TEXT",
  "ADMIN_BASE_FILTER_JSON",
  "VISUAL_DEFINITION_JSON",
  "DEFAULT_SORT_JSON",
];

export interface ReportVersionRow {
  VERSION_ID: number;
  REPORT_ID: number;
  VERSION_NUMBER: number;
  STATUS: string;
  REPORT_MODE: string;
  SQL_MODE: string | null;
  SQL_TEXT: string | null;
  ADMIN_BASE_FILTER_JSON: string | null;
  VISUAL_DEFINITION_JSON: string | null;
  DEFAULT_SORT_JSON: string | null;
  ROW_LIMIT: number | null;
  TIMEOUT_SECONDS: number | null;
  DEFINITION_HASH: string | null;
  PUBLISHED_AT: Date | null;
  SUPERSEDED_AT: Date | null;
  CREATED_AT: Date;
  CREATED_BY: string | null;
  UPDATED_AT: Date;
  UPDATED_BY: string | null;
}

export function toDomain(row: ReportVersionRow) {
  return {
    versionId: row.VERSION_ID,
    reportId: row.REPORT_ID,
    versionNumber: row.VERSION_NUMBER,
    status: row.STATUS as VersionStatus,
    reportMode: row.REPORT_MODE as ReportMode,
    sqlMode: row.SQL_MODE as SqlMode | null,
    sqlText: row.SQL_TEXT,
    adminBaseFilterJson: row.ADMIN_BASE_FILTER_JSON,
    visualDefinitionJson: row.VISUAL_DEFINITION_JSON,
    defaultSortJson: row.DEFAULT_SORT_JSON,
    rowLimit: row.ROW_LIMIT,
    timeoutSeconds: row.TIMEOUT_SECONDS,
    definitionHash: row.DEFINITION_HASH,
    publishedAt: row.PUBLISHED_AT,
    supersededAt: row.SUPERSEDED_AT,
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

export async function findById(conn: oracledb.Connection, versionId: number) {
  const result = await conn.execute<ReportVersionRow>(
    `SELECT * FROM REPORT_VERSIONS WHERE VERSION_ID = :1`,
    [versionId]
  );
  const row = result.rows?.[0];
  if (!row) return null;
  return toDomain(await materializeClobs(row, CLOB_FIELDS));
}

export async function findByReportId(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<ReportVersionRow>(
    `SELECT * FROM REPORT_VERSIONS WHERE REPORT_ID = :1 ORDER BY VERSION_NUMBER DESC`,
    [reportId]
  );
  return materializeClobsMany(result.rows ?? [], CLOB_FIELDS).then((rows) => rows.map(toDomain));
}

export async function findPublishedByReportId(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<ReportVersionRow>(
    `SELECT * FROM REPORT_VERSIONS WHERE REPORT_ID = :1 AND STATUS = 'PUBLISHED'`,
    [reportId]
  );
  const row = result.rows?.[0];
  if (!row) return null;
  return toDomain(await materializeClobs(row, CLOB_FIELDS));
}

export async function findDraftByReportId(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<ReportVersionRow>(
    `SELECT * FROM REPORT_VERSIONS WHERE REPORT_ID = :1 AND STATUS IN ('DRAFT', 'TESTING') ORDER BY VERSION_NUMBER DESC`,
    [reportId]
  );
  const row = result.rows?.[0];
  if (!row) return null;
  return toDomain(await materializeClobs(row, CLOB_FIELDS));
}

export async function getNextVersionNumber(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<{ MAX_VER: number }>(
    `SELECT NVL(MAX(VERSION_NUMBER), 0) AS MAX_VER FROM REPORT_VERSIONS WHERE REPORT_ID = :1`,
    [reportId]
  );
  return (result.rows?.[0]?.MAX_VER ?? 0) + 1;
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    reportId: number;
    versionNumber: number;
    status?: VersionStatus;
    reportMode: ReportMode;
    sqlMode?: SqlMode;
    sqlText?: string;
    adminBaseFilterJson?: string;
    visualDefinitionJson?: string;
    defaultSortJson?: string;
    rowLimit?: number;
    timeoutSeconds?: number;
    definitionHash?: string;
    createdBy?: string;
  }
) {
  await conn.execute(
    `INSERT INTO REPORT_VERSIONS
     (REPORT_ID, VERSION_NUMBER, STATUS, REPORT_MODE, SQL_MODE, SQL_TEXT,
      ADMIN_BASE_FILTER_JSON, VISUAL_DEFINITION_JSON, DEFAULT_SORT_JSON,
      ROW_LIMIT, TIMEOUT_SECONDS, DEFINITION_HASH, CREATED_BY, UPDATED_BY)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11, :12, :13, :14)`,
    [
      input.reportId,
      input.versionNumber,
      input.status ?? "DRAFT",
      input.reportMode,
      input.sqlMode ?? null,
      input.sqlText ?? null,
      input.adminBaseFilterJson ?? null,
      input.visualDefinitionJson ?? null,
      input.defaultSortJson ?? null,
      input.rowLimit ?? null,
      input.timeoutSeconds ?? null,
      input.definitionHash ?? null,
      input.createdBy ?? null,
      input.createdBy ?? null,
    ]
  );

  const result = await conn.execute<{ VERSION_ID: number }>(
    `SELECT VERSION_ID FROM REPORT_VERSIONS WHERE REPORT_ID = :1 AND VERSION_NUMBER = :2`,
    [input.reportId, input.versionNumber]
  );
  const id = result.rows?.[0]?.VERSION_ID;
  if (!id) throw new Error("Failed to retrieve new version ID");
  return id;
}

export async function update(
  conn: oracledb.Connection,
  versionId: number,
  input: {
    status?: VersionStatus;
    sqlText?: string;
    adminBaseFilterJson?: string;
    visualDefinitionJson?: string;
    defaultSortJson?: string;
    rowLimit?: number;
    timeoutSeconds?: number;
    definitionHash?: string;
    publishedAt?: Date;
    supersededAt?: Date;
  },
  updatedBy?: string
) {
  const sets: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (input.status !== undefined) {
    sets.push(`STATUS = :${idx++}`);
    binds.push(input.status);
  }
  if (input.sqlText !== undefined) {
    sets.push(`SQL_TEXT = :${idx++}`);
    binds.push(input.sqlText);
  }
  if (input.adminBaseFilterJson !== undefined) {
    sets.push(`ADMIN_BASE_FILTER_JSON = :${idx++}`);
    binds.push(input.adminBaseFilterJson);
  }
  if (input.visualDefinitionJson !== undefined) {
    sets.push(`VISUAL_DEFINITION_JSON = :${idx++}`);
    binds.push(input.visualDefinitionJson);
  }
  if (input.defaultSortJson !== undefined) {
    sets.push(`DEFAULT_SORT_JSON = :${idx++}`);
    binds.push(input.defaultSortJson);
  }
  if (input.rowLimit !== undefined) {
    sets.push(`ROW_LIMIT = :${idx++}`);
    binds.push(input.rowLimit);
  }
  if (input.timeoutSeconds !== undefined) {
    sets.push(`TIMEOUT_SECONDS = :${idx++}`);
    binds.push(input.timeoutSeconds);
  }
  if (input.definitionHash !== undefined) {
    sets.push(`DEFINITION_HASH = :${idx++}`);
    binds.push(input.definitionHash);
  }
  if (input.publishedAt !== undefined) {
    sets.push(`PUBLISHED_AT = :${idx++}`);
    binds.push(input.publishedAt);
  }
  if (input.supersededAt !== undefined) {
    sets.push(`SUPERSEDED_AT = :${idx++}`);
    binds.push(input.supersededAt);
  }

  if (sets.length === 0) return;

  sets.push(`UPDATED_AT = SYSDATE`);
  if (updatedBy) {
    sets.push(`UPDATED_BY = :${idx++}`);
    binds.push(updatedBy);
  }
  binds.push(versionId);

  await conn.execute(
    `UPDATE REPORT_VERSIONS SET ${sets.join(", ")} WHERE VERSION_ID = :${idx}`,
    binds
  );
}

export async function supersedePublished(conn: oracledb.Connection, reportId: number, updatedBy?: string) {
  const binds: any[] = [updatedBy || null, reportId];
  await conn.execute(
    `UPDATE REPORT_VERSIONS 
     SET STATUS = 'SUPERSEDED', 
         SUPERSEDED_AT = SYSTIMESTAMP, 
         UPDATED_AT = SYSTIMESTAMP, 
         UPDATED_BY = :1 
     WHERE REPORT_ID = :2 AND STATUS = 'PUBLISHED'`,
    binds
  );
}
