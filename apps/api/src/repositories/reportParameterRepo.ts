import type oracledb from "oracledb";
import { materializeClobsMany } from "../oracle/utils.js";

export interface ReportParameterRow {
  PARAMETER_ID: number;
  VERSION_ID: number;
  PARAM_NAME: string;
  DISPLAY_LABEL: string;
  DATAX_DATA_TYPE: string;
  IS_REQUIRED: string;
  IS_MULTI_VALUE: string;
  DEFAULT_EXPRESSION: string | null;
  DEFAULT_VALUE: string | null;
  UI_CONTROL: string;
  VALIDATION_RULES_JSON: string | null;
  IS_SENSITIVE: string;
  DISPLAY_ORDER: number;
  CREATED_AT: Date;
  UPDATED_AT: Date;
}

export function toDomain(row: ReportParameterRow) {
  return {
    parameterId: row.PARAMETER_ID,
    versionId: row.VERSION_ID,
    paramName: row.PARAM_NAME,
    displayLabel: row.DISPLAY_LABEL,
    dataxDataType: row.DATAX_DATA_TYPE as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    isRequired: row.IS_REQUIRED === "Y",
    isMultiValue: row.IS_MULTI_VALUE === "Y",
    defaultExpression: row.DEFAULT_EXPRESSION,
    defaultValue: row.DEFAULT_VALUE,
    uiControl: row.UI_CONTROL,
    validationRulesJson: row.VALIDATION_RULES_JSON,
    isSensitive: row.IS_SENSITIVE === "Y",
    displayOrder: row.DISPLAY_ORDER,
  };
}

export async function findByVersionId(conn: oracledb.Connection, versionId: number) {
  const result = await conn.execute<ReportParameterRow>(
    `SELECT * FROM REPORT_PARAMETERS WHERE VERSION_ID = :1 ORDER BY DISPLAY_ORDER`,
    [versionId]
  );
  return materializeClobsMany(result.rows ?? [], ["VALIDATION_RULES_JSON"]).then((rows) => rows.map(toDomain));
}

export async function deleteByVersionId(conn: oracledb.Connection, versionId: number) {
  await conn.execute(`DELETE FROM REPORT_PARAMETERS WHERE VERSION_ID = :1`, [versionId]);
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    versionId: number;
    paramName: string;
    displayLabel: string;
    dataxDataType: string;
    isRequired?: boolean;
    isMultiValue?: boolean;
    defaultExpression?: string;
    defaultValue?: string;
    uiControl?: string;
    validationRulesJson?: string;
    isSensitive?: boolean;
    displayOrder: number;
  }
) {
  await conn.execute(
    `INSERT INTO REPORT_PARAMETERS
     (VERSION_ID, PARAM_NAME, DISPLAY_LABEL, DATAX_DATA_TYPE, IS_REQUIRED, IS_MULTI_VALUE,
      DEFAULT_EXPRESSION, DEFAULT_VALUE, UI_CONTROL, VALIDATION_RULES_JSON, IS_SENSITIVE, DISPLAY_ORDER)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11, :12)`,
    [
      input.versionId,
      input.paramName,
      input.displayLabel,
      input.dataxDataType,
      input.isRequired !== false ? "Y" : "N",
      input.isMultiValue ? "Y" : "N",
      input.defaultExpression ?? null,
      input.defaultValue ?? null,
      input.uiControl ?? "TEXT",
      input.validationRulesJson ?? null,
      input.isSensitive ? "Y" : "N",
      input.displayOrder,
    ]
  );
}

export async function replaceByVersionId(
  conn: oracledb.Connection,
  versionId: number,
  parameters: Array<{
    paramName: string;
    displayLabel: string;
    dataxDataType: string;
    isRequired?: boolean;
    isMultiValue?: boolean;
    defaultExpression?: string;
    defaultValue?: string;
    uiControl?: string;
    validationRulesJson?: string;
    isSensitive?: boolean;
    displayOrder: number;
  }>
) {
  await deleteByVersionId(conn, versionId);
  for (const param of parameters) {
    await insert(conn, { versionId, ...param });
  }
}
