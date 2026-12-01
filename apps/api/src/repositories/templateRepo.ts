import type oracledb from "oracledb";
import { materializeClobsMany } from "../oracle/utils.js";

export interface TemplateRow {
  TEMPLATE_ID: number;
  REPORT_ID: number;
  VERSION_ID: number;
  USER_ID: number;
  TEMPLATE_NAME: string;
  DESCRIPTION: string | null;
  PARAMETERS_JSON: string | null;
  FILTER_TREE_JSON: string | null;
  SORTS_JSON: string | null;
  SELECTED_COLUMNS: string | null;
  COMPATIBILITY_STATUS: string;
  LAST_CHECKED_AT: Date | null;
  CREATED_AT: Date;
  UPDATED_AT: Date;
}

const CLOB_FIELDS = ["PARAMETERS_JSON", "FILTER_TREE_JSON", "SORTS_JSON", "SELECTED_COLUMNS"];

export function toDomain(row: TemplateRow) {
  return {
    templateId: row.TEMPLATE_ID,
    reportId: row.REPORT_ID,
    versionId: row.VERSION_ID,
    userId: row.USER_ID,
    templateName: row.TEMPLATE_NAME,
    description: row.DESCRIPTION,
    parameters: safeParse(row.PARAMETERS_JSON) as Record<string, unknown> | null,
    filterTree: safeParse(row.FILTER_TREE_JSON),
    sorts: safeParse(row.SORTS_JSON) as Array<{ alias: string; direction: "ASC" | "DESC" }> | null,
    selectedColumns: safeParse(row.SELECTED_COLUMNS) as string[] | null,
    compatibilityStatus: row.COMPATIBILITY_STATUS as "UNKNOWN" | "COMPATIBLE" | "NEEDS_REVIEW" | "INVALID",
    lastCheckedAt: row.LAST_CHECKED_AT,
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

function safeParse(json: string | null): unknown {
  if (!json) return null;
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function findById(conn: oracledb.Connection, templateId: number) {
  const result = await conn.execute<TemplateRow>(
    `SELECT * FROM REPORT_TEMPLATES WHERE TEMPLATE_ID = :1`,
    [templateId]
  );
  const row = result.rows?.[0];
  if (!row) return null;
  const materialized = await materializeClobsMany([row] as unknown as Record<string, unknown>[], CLOB_FIELDS);
  return toDomain(materialized[0] as unknown as TemplateRow);
}

export async function findByReportAndUser(
  conn: oracledb.Connection,
  reportId: number,
  userId: number
) {
  const result = await conn.execute<TemplateRow>(
    `SELECT * FROM REPORT_TEMPLATES WHERE REPORT_ID = :1 AND USER_ID = :2 ORDER BY TEMPLATE_NAME`,
    [reportId, userId]
  );
  const rows = await materializeClobsMany(result.rows as unknown as Record<string, unknown>[], CLOB_FIELDS);
  return rows.map((row) => toDomain(row as unknown as TemplateRow));
}

export async function findByUser(
  conn: oracledb.Connection,
  userId: number,
  page = 1,
  pageSize = 50
) {
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM REPORT_TEMPLATES WHERE USER_ID = :1`,
    [userId]
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute(
    `SELECT t.*, r.REPORT_NAME, r.REPORT_CODE
     FROM REPORT_TEMPLATES t
     JOIN REPORTS r ON r.REPORT_ID = t.REPORT_ID
     WHERE t.USER_ID = :1
     ORDER BY r.REPORT_NAME, t.TEMPLATE_NAME
     OFFSET :${2} ROWS FETCH NEXT :${3} ROWS ONLY`,
    [userId, offset, pageSize]
  );

  const rows = await materializeClobsMany(
    (result.rows ?? []) as Record<string, unknown>[],
    CLOB_FIELDS
  );
  return {
    templates: rows.map((row) => ({
      ...toDomain(row as unknown as TemplateRow),
      reportName: row.REPORT_NAME as string,
      reportCode: row.REPORT_CODE as string,
    })),
    total,
    page,
    pageSize,
  };
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    reportId: number;
    versionId: number;
    userId: number;
    templateName: string;
    description?: string;
    parameters?: Record<string, unknown> | null;
    filterTree?: unknown;
    sorts?: unknown;
    selectedColumns?: string[];
  }
) {
  await conn.execute(
    `INSERT INTO REPORT_TEMPLATES
     (REPORT_ID, VERSION_ID, USER_ID, TEMPLATE_NAME, DESCRIPTION,
      PARAMETERS_JSON, FILTER_TREE_JSON, SORTS_JSON, SELECTED_COLUMNS)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9)`,
    [
      input.reportId,
      input.versionId,
      input.userId,
      input.templateName,
      input.description ?? null,
      input.parameters ? JSON.stringify(input.parameters) : null,
      input.filterTree ? JSON.stringify(input.filterTree) : null,
      input.sorts ? JSON.stringify(input.sorts) : null,
      input.selectedColumns ? JSON.stringify(input.selectedColumns) : null,
    ]
  );

  const result = await conn.execute<{ TEMPLATE_ID: number }>(
    `SELECT TEMPLATE_ID FROM REPORT_TEMPLATES
     WHERE REPORT_ID = :1 AND USER_ID = :2 AND TEMPLATE_NAME = :3`,
    [input.reportId, input.userId, input.templateName]
  );
  const id = result.rows?.[0]?.TEMPLATE_ID;
  if (!id) throw new Error("Failed to retrieve new template ID");
  return id;
}

export async function update(
  conn: oracledb.Connection,
  templateId: number,
  input: {
    templateName?: string;
    description?: string;
    versionId?: number;
    parameters?: Record<string, unknown> | null;
    filterTree?: unknown;
    sorts?: unknown;
    selectedColumns?: string[];
    compatibilityStatus?: string;
    lastCheckedAt?: Date;
  }
) {
  const sets: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (input.templateName !== undefined) {
    sets.push(`TEMPLATE_NAME = :${idx++}`);
    binds.push(input.templateName);
  }
  if (input.description !== undefined) {
    sets.push(`DESCRIPTION = :${idx++}`);
    binds.push(input.description);
  }
  if (input.versionId !== undefined) {
    sets.push(`VERSION_ID = :${idx++}`);
    binds.push(input.versionId);
  }
  if (input.parameters !== undefined) {
    sets.push(`PARAMETERS_JSON = :${idx++}`);
    binds.push(input.parameters ? JSON.stringify(input.parameters) : null);
  }
  if (input.filterTree !== undefined) {
    sets.push(`FILTER_TREE_JSON = :${idx++}`);
    binds.push(input.filterTree ? JSON.stringify(input.filterTree) : null);
  }
  if (input.sorts !== undefined) {
    sets.push(`SORTS_JSON = :${idx++}`);
    binds.push(input.sorts ? JSON.stringify(input.sorts) : null);
  }
  if (input.selectedColumns !== undefined) {
    sets.push(`SELECTED_COLUMNS = :${idx++}`);
    binds.push(input.selectedColumns ? JSON.stringify(input.selectedColumns) : null);
  }
  if (input.compatibilityStatus !== undefined) {
    sets.push(`COMPATIBILITY_STATUS = :${idx++}`);
    binds.push(input.compatibilityStatus);
  }
  if (input.lastCheckedAt !== undefined) {
    sets.push(`LAST_CHECKED_AT = :${idx++}`);
    binds.push(input.lastCheckedAt);
  }

  if (sets.length === 0) return;

  sets.push(`UPDATED_AT = SYSDATE`);
  binds.push(templateId);

  await conn.execute(
    `UPDATE REPORT_TEMPLATES SET ${sets.join(", ")} WHERE TEMPLATE_ID = :${idx}`,
    binds
  );
}

export async function remove(conn: oracledb.Connection, templateId: number) {
  await conn.execute(`DELETE FROM REPORT_TEMPLATES WHERE TEMPLATE_ID = :1`, [templateId]);
}

// ---------- Favorites ----------

export async function addFavorite(conn: oracledb.Connection, reportId: number, userId: number) {
  await conn.execute(
    `INSERT INTO REPORT_FAVORITES (REPORT_ID, USER_ID) VALUES (:1, :2)`,
    [reportId, userId]
  );
}

export async function removeFavorite(conn: oracledb.Connection, reportId: number, userId: number) {
  await conn.execute(
    `DELETE FROM REPORT_FAVORITES WHERE REPORT_ID = :1 AND USER_ID = :2`,
    [reportId, userId]
  );
}

export async function isFavorite(conn: oracledb.Connection, reportId: number, userId: number) {
  const result = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM REPORT_FAVORITES WHERE REPORT_ID = :1 AND USER_ID = :2`,
    [reportId, userId]
  );
  return (result.rows?.[0]?.CNT ?? 0) > 0;
}

export async function listFavorites(conn: oracledb.Connection, userId: number) {
  const result = await conn.execute(
    `SELECT f.REPORT_ID, r.REPORT_NAME, r.REPORT_CODE, r.DESCRIPTION,
            f.CREATED_AT AS FAVORITED_AT
     FROM REPORT_FAVORITES f
     JOIN REPORTS r ON r.REPORT_ID = f.REPORT_ID
     WHERE f.USER_ID = :1
     ORDER BY r.REPORT_NAME`,
    [userId]
  );
  return (result.rows ?? []).map((row) => {
    const colNames = result.metaData!.map((m) => m.name ?? "");
    const rowArr = row as unknown[];
    const obj: Record<string, unknown> = {};
    for (let idx = 0; idx < colNames.length; idx++) {
      const name = colNames[idx];
      if (name) obj[name] = rowArr[idx];
    }
    return obj as {
      reportId: number;
      reportName: string;
      reportCode: string;
      description: string | null;
      favoritedAt: Date;
    };
  });
}

export async function revalidateByVersion(
  conn: oracledb.Connection,
  versionId: number,
  compatibilityStatus: string
) {
  await conn.execute(
    `UPDATE REPORT_TEMPLATES
     SET COMPATIBILITY_STATUS = :1, LAST_CHECKED_AT = SYSDATE, UPDATED_AT = SYSDATE
     WHERE VERSION_ID = :2`,
    [compatibilityStatus, versionId]
  );
}
