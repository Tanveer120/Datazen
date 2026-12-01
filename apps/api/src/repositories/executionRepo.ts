import oracledb from "oracledb";

export interface ExecutionRow {
  EXECUTION_ID: number;
  REPORT_ID: number;
  VERSION_ID: number;
  EXECUTED_BY: number | null;
  STATUS: string;
  ROW_COUNT: number | null;
  ELAPSED_MS: number | null;
  ERROR_MESSAGE: string | null;
  ERROR_CATEGORY: string | null;
  PARAMETER_SNAPSHOT: string | null;
  SQL_HASH: string | null;
  IS_TRUNCATED: string;
  CREATED_AT: Date;
  FINISHED_AT: Date | null;
}

export function toDomain(row: ExecutionRow) {
  return {
    executionId: row.EXECUTION_ID,
    reportId: row.REPORT_ID,
    versionId: row.VERSION_ID,
    executedBy: row.EXECUTED_BY,
    status: row.STATUS,
    rowCount: row.ROW_COUNT ?? 0,
    elapsedMs: row.ELAPSED_MS,
    errorMessage: row.ERROR_MESSAGE,
    errorCategory: row.ERROR_CATEGORY,
    isTruncated: row.IS_TRUNCATED === "Y",
    createdAt: row.CREATED_AT,
    finishedAt: row.FINISHED_AT,
  };
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    reportId: number;
    versionId: number;
    executedBy: number;
    sqlHash?: string;
    parameterSnapshot?: string;
  }
): Promise<number> {
  const result = await conn.execute(
    `DECLARE
       l_id NUMBER;
     BEGIN
       INSERT INTO REPORT_EXECUTIONS (REPORT_ID, VERSION_ID, EXECUTED_BY, SQL_HASH, PARAMETER_SNAPSHOT)
       VALUES (:1, :2, :3, :4, :5)
       RETURNING EXECUTION_ID INTO l_id;
       :6 := l_id;
     END;`,
    [
      input.reportId,
      input.versionId,
      input.executedBy,
      input.sqlHash ?? null,
      input.parameterSnapshot ?? null,
      { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    ]
  );
  const outBinds = result.outBinds as unknown as number[];
  if (!outBinds || outBinds[0] === undefined) throw new Error("Failed to get execution ID");
  return outBinds[0];
}

export async function markSuccess(
  conn: oracledb.Connection,
  executionId: number,
  rowCount: number,
  elapsedMs: number,
  isTruncated: boolean
): Promise<void> {
  await conn.execute(
    `UPDATE REPORT_EXECUTIONS
     SET STATUS = 'SUCCESS', ROW_COUNT = :1, ELAPSED_MS = :2, IS_TRUNCATED = :3, FINISHED_AT = SYSTIMESTAMP
     WHERE EXECUTION_ID = :4`,
    [rowCount, elapsedMs, isTruncated ? "Y" : "N", executionId]
  );
}

export async function markError(
  conn: oracledb.Connection,
  executionId: number,
  errorMessage: string,
  errorCategory: string,
  elapsedMs: number,
  status: string = "ERROR"
): Promise<void> {
  await conn.execute(
    `UPDATE REPORT_EXECUTIONS
     SET STATUS = :1, ERROR_MESSAGE = :2, ERROR_CATEGORY = :3, ELAPSED_MS = :4, FINISHED_AT = SYSTIMESTAMP
     WHERE EXECUTION_ID = :5`,
    [status, errorMessage, errorCategory, elapsedMs, executionId]
  );
}

export async function listByReport(
  conn: oracledb.Connection,
  reportId: number,
  page = 1,
  pageSize = 20
) {
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM REPORT_EXECUTIONS WHERE REPORT_ID = :1`,
    [reportId]
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute(
    `SELECT e.*, u.USERNAME AS EXECUTED_BY_NAME
     FROM REPORT_EXECUTIONS e
     LEFT JOIN USERS u ON u.USER_ID = e.EXECUTED_BY
     WHERE e.REPORT_ID = :1
     ORDER BY e.CREATED_AT DESC
     OFFSET :2 ROWS FETCH NEXT :3 ROWS ONLY`,
    [reportId, offset, pageSize]
  );

  return {
    executions: (result.rows ?? []).map((row) => ({
      ...toDomain(row as ExecutionRow),
      executedByName: (row as Record<string, unknown>).EXECUTED_BY_NAME as string | null,
    })),
    total,
    page,
    pageSize,
  };
}

export async function findById(conn: oracledb.Connection, executionId: number) {
  const result = await conn.execute<ExecutionRow>(
    `SELECT * FROM REPORT_EXECUTIONS WHERE EXECUTION_ID = :1`,
    [executionId]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}
