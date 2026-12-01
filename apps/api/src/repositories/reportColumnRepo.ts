import type oracledb from "oracledb";

export interface ReportColumnRow {
  COLUMN_ID: number;
  VERSION_ID: number;
  COLUMN_KEY: string;
  RESULT_ALIAS: string;
  SOURCE_EXPRESSION: string;
  DISPLAY_LABEL: string;
  DATAX_DATA_TYPE: string;
  FORMAT_MASK: string | null;
  IS_SELECTABLE: string;
  IS_DEFAULT_OUTPUT: string;
  IS_SORTABLE: string;
  IS_SENSITIVE: string;
  DISPLAY_ORDER: number;
  CREATED_AT: Date;
  UPDATED_AT: Date;
}

export function toDomain(row: ReportColumnRow) {
  return {
    columnId: row.COLUMN_ID,
    versionId: row.VERSION_ID,
    columnKey: row.COLUMN_KEY,
    resultAlias: row.RESULT_ALIAS,
    sourceExpression: row.SOURCE_EXPRESSION,
    displayLabel: row.DISPLAY_LABEL,
    dataxDataType: row.DATAX_DATA_TYPE as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    formatMask: row.FORMAT_MASK,
    isSelectable: row.IS_SELECTABLE === "Y",
    isDefaultOutput: row.IS_DEFAULT_OUTPUT === "Y",
    isSortable: row.IS_SORTABLE === "Y",
    isSensitive: row.IS_SENSITIVE === "Y",
    displayOrder: row.DISPLAY_ORDER,
  };
}

export async function findByVersionId(conn: oracledb.Connection, versionId: number) {
  const result = await conn.execute<ReportColumnRow>(
    `SELECT * FROM REPORT_COLUMNS WHERE VERSION_ID = :1 ORDER BY DISPLAY_ORDER`,
    [versionId]
  );
  return (result.rows ?? []).map(toDomain);
}

export async function findByColumnKey(conn: oracledb.Connection, versionId: number, columnKey: string) {
  const result = await conn.execute<ReportColumnRow>(
    `SELECT * FROM REPORT_COLUMNS WHERE VERSION_ID = :1 AND COLUMN_KEY = :2`,
    [versionId, columnKey]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function deleteByVersionId(conn: oracledb.Connection, versionId: number) {
  await conn.execute(`DELETE FROM REPORT_COLUMNS WHERE VERSION_ID = :1`, [versionId]);
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    versionId: number;
    columnKey: string;
    resultAlias: string;
    sourceExpression: string;
    displayLabel: string;
    dataxDataType: string;
    formatMask?: string;
    isSelectable?: boolean;
    isDefaultOutput?: boolean;
    isSortable?: boolean;
    isSensitive?: boolean;
    displayOrder: number;
  }
) {
  await conn.execute(
    `INSERT INTO REPORT_COLUMNS
     (VERSION_ID, COLUMN_KEY, RESULT_ALIAS, SOURCE_EXPRESSION, DISPLAY_LABEL, DATAX_DATA_TYPE,
      FORMAT_MASK, IS_SELECTABLE, IS_DEFAULT_OUTPUT, IS_SORTABLE, IS_SENSITIVE, DISPLAY_ORDER)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11, :12)`,
    [
      input.versionId,
      input.columnKey,
      input.resultAlias,
      input.sourceExpression,
      input.displayLabel,
      input.dataxDataType,
      input.formatMask ?? null,
      input.isSelectable !== false ? "Y" : "N",
      input.isDefaultOutput ? "Y" : "N",
      input.isSortable ? "Y" : "N",
      input.isSensitive ? "Y" : "N",
      input.displayOrder,
    ]
  );
}

export async function replaceByVersionId(
  conn: oracledb.Connection,
  versionId: number,
  columns: Array<{
    columnKey: string;
    resultAlias: string;
    sourceExpression: string;
    displayLabel: string;
    dataxDataType: string;
    formatMask?: string;
    isSelectable?: boolean;
    isDefaultOutput?: boolean;
    isSortable?: boolean;
    isSensitive?: boolean;
    displayOrder: number;
  }>
) {
  await deleteByVersionId(conn, versionId);
  for (const col of columns) {
    await insert(conn, { versionId, ...col });
  }
}
