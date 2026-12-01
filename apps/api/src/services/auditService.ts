import type oracledb from "oracledb";
import { insert as auditInsert, type AuditEvent } from "../repositories/auditRepo.js";
import { logger } from "../config/logger.js";

export async function emitAudit(
  conn: oracledb.Connection,
  event: AuditEvent
) {
  try {
    await auditInsert(conn, event);
  } catch (err) {
    logger.error({ err, eventType: event.eventType }, "Audit event failed");
  }
}

export function emitSuccess(
  conn: oracledb.Connection,
  event: Omit<AuditEvent, "outcome">
) {
  return emitAudit(conn, { ...event, outcome: "SUCCESS" });
}

export function emitFailure(
  conn: oracledb.Connection,
  event: Omit<AuditEvent, "outcome">
) {
  return emitAudit(conn, { ...event, outcome: "FAILURE" });
}

export function emitError(
  conn: oracledb.Connection,
  event: Omit<AuditEvent, "outcome">
) {
  return emitAudit(conn, { ...event, outcome: "ERROR" });
}
