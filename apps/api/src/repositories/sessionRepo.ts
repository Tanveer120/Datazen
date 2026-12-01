import type oracledb from "oracledb";
import { createHash } from "node:crypto";

export interface SessionRow {
  SESSION_ID: string;
  USER_ID: number;
  REFRESH_TOKEN_HASH: string;
  ISSUED_AT: Date;
  EXPIRES_AT: Date;
  ABSOLUTE_EXPIRES_AT: Date;
  REVOKED_AT: Date | null;
  REVOKE_REASON: string | null;
  IP_ADDRESS: string | null;
  USER_AGENT: string | null;
  ROTATED_FROM: string | null;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    sessionId: string;
    userId: number;
    refreshToken: string;
    expiresAt: Date;
    absoluteExpiresAt: Date;
    ipAddress?: string;
    userAgent?: string;
    rotatedFrom?: string;
  }
) {
  await conn.execute(
    `INSERT INTO USER_SESSIONS
     (SESSION_ID, USER_ID, REFRESH_TOKEN_HASH, EXPIRES_AT, ABSOLUTE_EXPIRES_AT, IP_ADDRESS, USER_AGENT, ROTATED_FROM)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8)`,
    [
      input.sessionId,
      input.userId,
      hashToken(input.refreshToken),
      input.expiresAt,
      input.absoluteExpiresAt,
      input.ipAddress ?? null,
      input.userAgent ?? null,
      input.rotatedFrom ?? null,
    ]
  );
}

export async function findByTokenHash(
  conn: oracledb.Connection,
  refreshToken: string
) {
  const hash = hashToken(refreshToken);
  const result = await conn.execute<SessionRow>(
    `SELECT * FROM USER_SESSIONS WHERE REFRESH_TOKEN_HASH = :1`,
    [hash]
  );
  return result.rows?.[0] ?? null;
}

export async function revoke(
  conn: oracledb.Connection,
  sessionId: string,
  reason?: string
) {
  await conn.execute(
    `UPDATE USER_SESSIONS SET REVOKED_AT = SYSTIMESTAMP, REVOKE_REASON = :1 WHERE SESSION_ID = :2 AND REVOKED_AT IS NULL`,
    [reason ?? "revoked", sessionId]
  );
}

export async function revokeAllForUser(
  conn: oracledb.Connection,
  userId: number,
  reason?: string
) {
  await conn.execute(
    `UPDATE USER_SESSIONS SET REVOKED_AT = SYSTIMESTAMP, REVOKE_REASON = :1 WHERE USER_ID = :2 AND REVOKED_AT IS NULL`,
    [reason ?? "revoked_all", userId]
  );
}

export async function markRotated(
  conn: oracledb.Connection,
  oldSessionId: string
) {
  await conn.execute(
    `UPDATE USER_SESSIONS SET REVOKED_AT = SYSTIMESTAMP, REVOKE_REASON = 'rotated' WHERE SESSION_ID = :1`,
    [oldSessionId]
  );
}

export async function deleteExpired(conn: oracledb.Connection) {
  await conn.execute(
    `DELETE FROM USER_SESSIONS WHERE ABSOLUTE_EXPIRES_AT < SYSDATE OR (REVOKED_AT IS NOT NULL AND REVOKED_AT < SYSDATE - 7)`
  );
}
