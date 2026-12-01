import type oracledb from "oracledb";

export interface AuditEvent {
  eventCategory: string;
  eventType: string;
  outcome?: "SUCCESS" | "FAILURE" | "ERROR";
  actorUserId?: number;
  actorUsername?: string;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  detailJson?: Record<string, unknown>;
  requestId?: string;
  executionId?: string;
  ipAddress?: string;
  userAgent?: string;
}

export async function insert(conn: oracledb.Connection, event: AuditEvent) {
  await conn.execute(
    `INSERT INTO AUDIT_EVENTS
     (EVENT_CATEGORY, EVENT_TYPE, OUTCOME, ACTOR_USER_ID, ACTOR_USERNAME,
      TARGET_TYPE, TARGET_ID, TARGET_LABEL, DETAIL_JSON,
      REQUEST_ID, EXECUTION_ID, IP_ADDRESS, USER_AGENT)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10, :11, :12, :13)`,
    [
      event.eventCategory,
      event.eventType,
      event.outcome ?? "SUCCESS",
      event.actorUserId ?? null,
      event.actorUsername ?? null,
      event.targetType ?? null,
      event.targetId ?? null,
      event.targetLabel ?? null,
      event.detailJson ? JSON.stringify(event.detailJson) : null,
      event.requestId ?? null,
      event.executionId ?? null,
      event.ipAddress ?? null,
      event.userAgent ?? null,
    ]
  );
}

export async function scrubAuditFilesFromLogs(conn: oracledb.Connection, dates: string[]) {
  if (!dates || dates.length === 0) return;
  const binds: Record<string, string> = {};
  const inClauses: string[] = [];
  dates.forEach((date, i) => {
    binds[`d${i}`] = date;
    inClauses.push(`:${`d${i}`}`);
  });
  
  const sql = `
    UPDATE AUDIT_EVENTS 
    SET DETAIL_JSON = JSON_MERGEPATCH(DETAIL_JSON, '{"inputFileName": null, "outputFileName": null}') 
    WHERE EVENT_CATEGORY = 'REPORT_EXECUTION' 
      AND DETAIL_JSON IS NOT NULL
      AND JSON_VALUE(DETAIL_JSON, '$.auditDateFolder') IN (${inClauses.join(", ")})
  `;
  
  await conn.execute(sql, binds as any);
}
