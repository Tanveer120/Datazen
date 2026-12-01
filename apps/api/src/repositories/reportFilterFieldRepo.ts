import type oracledb from "oracledb";
import { materializeClobsMany } from "../oracle/utils.js";

export interface ReportFilterFieldRow {
  FILTER_FIELD_ID: number;
  VERSION_ID: number;
  FIELD_KEY: string;
  DISPLAY_LABEL: string;
  EXPRESSION: string;
  DATAX_DATA_TYPE: string;
  IS_CASE_INSENSITIVE: string;
  IS_LARGE_INPUT_ENABLED: string;
  VALUE_SOURCE: string;
  STATIC_VALUES_JSON: string | null;
  LOOKUP_QUERY_ID: number | null;
  DISPLAY_ORDER: number;
  CREATED_AT: Date;
  UPDATED_AT: Date;
}

export interface FilterOperator {
  FILTER_FIELD_ID: number;
  OPERATOR_CODE: string;
}

export interface LookupQueryRow {
  LOOKUP_QUERY_ID: number;
  QUERY_NAME: string;
  SQL_TEXT: string;
  IS_ACTIVE: string;
  CACHE_TTL_SECONDS: number | null;
}

export function toDomain(row: ReportFilterFieldRow) {
  return {
    filterFieldId: row.FILTER_FIELD_ID,
    versionId: row.VERSION_ID,
    fieldKey: row.FIELD_KEY,
    displayLabel: row.DISPLAY_LABEL,
    expression: row.EXPRESSION,
    dataxDataType: row.DATAX_DATA_TYPE as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    isCaseInsensitive: row.IS_CASE_INSENSITIVE === "Y",
    isLargeInputEnabled: row.IS_LARGE_INPUT_ENABLED === "Y",
    valueSource: row.VALUE_SOURCE as "STATIC" | "LOOKUP" | "NONE",
    staticValuesJson: row.STATIC_VALUES_JSON,
    lookupQueryId: row.LOOKUP_QUERY_ID,
    displayOrder: row.DISPLAY_ORDER,
  };
}

export async function findByVersionId(conn: oracledb.Connection, versionId: number) {
  const result = await conn.execute<ReportFilterFieldRow>(
    `SELECT * FROM REPORT_FILTER_FIELDS WHERE VERSION_ID = :1 ORDER BY DISPLAY_ORDER`,
    [versionId]
  );
  return materializeClobsMany(result.rows ?? [], ["STATIC_VALUES_JSON"]).then((rows) => rows.map(toDomain));
}

export async function getOperators(conn: oracledb.Connection, filterFieldId: number) {
  const result = await conn.execute<FilterOperator>(
    `SELECT FILTER_FIELD_ID, OPERATOR_CODE FROM REPORT_FILTER_OPERATORS WHERE FILTER_FIELD_ID = :1`,
    [filterFieldId]
  );
  return (result.rows ?? []).map((r) => ({
    filterFieldId: r.FILTER_FIELD_ID,
    operatorCode: r.OPERATOR_CODE,
  }));
}

export async function deleteByVersionId(conn: oracledb.Connection, versionId: number) {
  await conn.execute(
    `DELETE FROM REPORT_FILTER_OPERATORS WHERE FILTER_FIELD_ID IN (SELECT FILTER_FIELD_ID FROM REPORT_FILTER_FIELDS WHERE VERSION_ID = :1)`,
    [versionId]
  );
  await conn.execute(`DELETE FROM REPORT_FILTER_FIELDS WHERE VERSION_ID = :1`, [versionId]);
}

export async function insertField(
  conn: oracledb.Connection,
  input: {
    versionId: number;
    fieldKey: string;
    displayLabel: string;
    expression: string;
    dataxDataType: string;
    isCaseInsensitive?: boolean;
    isLargeInputEnabled?: boolean;
    valueSource?: string;
    staticValuesJson?: string;
    lookupQueryId?: number;
    displayOrder: number;
    operators?: string[];
  }
) {
  await conn.execute(
    `INSERT INTO REPORT_FILTER_FIELDS
     (VERSION_ID, FIELD_KEY, DISPLAY_LABEL, EXPRESSION, DATAX_DATA_TYPE,
      IS_CASE_INSENSITIVE, IS_LARGE_INPUT_ENABLED, VALUE_SOURCE, STATIC_VALUES_JSON,
      LOOKUP_QUERY_ID, DISPLAY_ORDER)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11)`,
    [
      input.versionId,
      input.fieldKey,
      input.displayLabel,
      input.expression,
      input.dataxDataType,
      input.isCaseInsensitive ? "Y" : "N",
      input.isLargeInputEnabled ? "Y" : "N",
      input.valueSource ?? "NONE",
      input.staticValuesJson ?? null,
      input.lookupQueryId ?? null,
      input.displayOrder,
    ]
  );

  const result = await conn.execute<{ FILTER_FIELD_ID: number }>(
    `SELECT FILTER_FIELD_ID FROM REPORT_FILTER_FIELDS WHERE VERSION_ID = :1 AND FIELD_KEY = :2`,
    [input.versionId, input.fieldKey]
  );
  const fieldId = result.rows?.[0]?.FILTER_FIELD_ID;
  if (!fieldId) throw new Error("Failed to retrieve new filter field ID");

  if (input.operators && input.operators.length > 0) {
    for (const op of input.operators) {
      await conn.execute(
        `INSERT INTO REPORT_FILTER_OPERATORS (FILTER_FIELD_ID, OPERATOR_CODE) VALUES (:1, :2)`,
        [fieldId, op]
      );
    }
  }

  return fieldId;
}

export async function replaceByVersionId(
  conn: oracledb.Connection,
  versionId: number,
  fields: Array<{
    fieldKey: string;
    displayLabel: string;
    expression: string;
    dataxDataType: string;
    isCaseInsensitive?: boolean;
    isLargeInputEnabled?: boolean;
    valueSource?: string;
    staticValuesJson?: string;
    lookupQueryId?: number;
    displayOrder: number;
    operators?: string[];
  }>
) {
  await deleteByVersionId(conn, versionId);
  for (const field of fields) {
    await insertField(conn, { versionId, ...field });
  }
}

export async function listLookupQueries(conn: oracledb.Connection) {
  const result = await conn.execute<LookupQueryRow>(
    `SELECT * FROM LOOKUP_QUERIES WHERE IS_ACTIVE = 'Y' ORDER BY QUERY_NAME`
  );
  return (result.rows ?? []).map((r) => ({
    lookupQueryId: r.LOOKUP_QUERY_ID,
    queryName: r.QUERY_NAME,
    sqlText: r.SQL_TEXT,
    cacheTtlSeconds: r.CACHE_TTL_SECONDS,
  }));
}
