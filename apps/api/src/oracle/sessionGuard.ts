/**
 * Session Guard
 *
 * Uses AsyncLocalStorage to prevent nested connection acquisition
 * within the same request context. Each request gets one connection;
 * calling getConnection() a second time within the same async context
 * throws an error, preventing accidental pool exhaustion.
 *
 * Also exposes the current ExecutionSession (if any) so that GTT
 * operations can access the session ID without passing it through
 * every function signature.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { ExecutionSession } from "./executionSession.js";

interface SessionStore {
  executionSession?: ExecutionSession;
  connectionBorrowed: boolean;
}

export const sessionStore = new AsyncLocalStorage<SessionStore>();

/**
 * Run a function within a session guard context.
 * The context tracks whether a connection has been borrowed.
 */
export async function runWithGuard<T>(
  fn: () => Promise<T>
): Promise<T> {
  const store: SessionStore = { connectionBorrowed: false };
  return sessionStore.run(store, fn);
}

/**
 * Run a function with an existing ExecutionSession attached.
 * Used by executionService to make the session available
 * to GTT loader and compiler without passing it everywhere.
 */
export async function runWithExecutionSession<T>(
  session: ExecutionSession,
  fn: () => Promise<T>
): Promise<T> {
  const store: SessionStore = { executionSession: session, connectionBorrowed: true };
  return sessionStore.run(store, fn);
}

/**
 * Mark that a connection has been borrowed within the current context.
 * Throws if one was already borrowed (nested acquisition).
 */
export function markConnectionBorrowed(): void {
  const store = sessionStore.getStore();
  if (!store) return; // No guard active — fine for pool.getConnection() callers
  if (store.connectionBorrowed) {
    throw new Error(
      "Nested connection acquisition detected. " +
      "Reuse the existing connection instead of calling getConnection() again."
    );
  }
  store.connectionBorrowed = true;
}

/**
 * Get the current ExecutionSession (if one is active).
 * Returns undefined when called outside an execution context.
 */
export function currentExecutionSession(): ExecutionSession | undefined {
  return sessionStore.getStore()?.executionSession;
}
