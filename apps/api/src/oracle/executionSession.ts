/**
 * Execution Session
 *
 * Wraps an oracledb Connection with metadata:
 *  - Unique session ID (UUID) for GTT partitioning
 *  - Ownership tracking (which request "owns" this connection)
 *  - Cancellation flag
 *  - Timeout deadline
 */

import type oracledb from "oracledb";
import { randomUUID } from "node:crypto";

export interface ExecutionSession {
  /** Unique ID — used as GTT SESSION_ID */
  sessionId: string;
  /** The underlying oracledb connection */
  conn: oracledb.Connection;
  /** User ID that owns this execution */
  userId: number;
  /** Execution record ID (set after insert) */
  executionId?: number;
  /** Absolute deadline (ms epoch) — 0 means no timeout */
  deadlineMs: number;
  /** Set to true when cancellation is requested */
  cancelled: boolean;
  /** Whether the connection has been released/broken */
  released: boolean;
}

export function createExecutionSession(
  conn: oracledb.Connection,
  userId: number,
  timeoutMs: number
): ExecutionSession {
  return {
    sessionId: randomUUID(),
    conn,
    userId,
    deadlineMs: timeoutMs > 0 ? Date.now() + timeoutMs : 0,
    cancelled: false,
    released: false,
  };
}

/**
 * Check whether the session has been cancelled or timed out.
 * Throws if so.
 */
export function assertAlive(session: ExecutionSession): void {
  if (session.cancelled) {
    throw Object.assign(new Error("Execution cancelled"), { code: "CANCELLED" });
  }
  if (session.deadlineMs > 0 && Date.now() >= session.deadlineMs) {
    throw Object.assign(new Error("Execution timed out"), { code: "TIMEOUT" });
  }
}

/**
 * Release the connection safely.
 */
export async function releaseSession(session: ExecutionSession): Promise<void> {
  if (session.released) return;
  session.released = true;
  try {
    await session.conn.close();
  } catch {
    // Connection may already be broken — ignore
  }
}
