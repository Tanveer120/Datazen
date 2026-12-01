import { describe, it, expect, beforeEach } from "vitest";
import {
  createExecutionSession,
  assertAlive,
  releaseSession,
} from "../../apps/api/src/oracle/executionSession.js";
import {
  runWithGuard,
  runWithExecutionSession,
  markConnectionBorrowed,
  currentExecutionSession,
} from "../../apps/api/src/oracle/sessionGuard.js";
import {
  initSemaphores,
  acquireSlot,
  releaseSlot,
  resetSemaphores,
  getSemaphoreStats,
} from "../../apps/api/src/services/semaphore.js";

// ---------- ExecutionSession ----------

describe("createExecutionSession", () => {
  it("creates a session with a unique ID", () => {
    const session = createExecutionSession({} as never, 1, 60000);
    expect(session.sessionId).toBeTruthy();
    expect(typeof session.sessionId).toBe("string");
    expect(session.sessionId.length).toBeGreaterThan(0);
  });

  it("sets userId and deadline", () => {
    const before = Date.now();
    const session = createExecutionSession({} as never, 42, 5000);
    expect(session.userId).toBe(42);
    expect(session.deadlineMs).toBeGreaterThanOrEqual(before + 5000);
  });

  it("sets deadline to 0 when timeoutMs is 0", () => {
    const session = createExecutionSession({} as never, 1, 0);
    expect(session.deadlineMs).toBe(0);
  });

  it("generates unique session IDs", () => {
    const s1 = createExecutionSession({} as never, 1, 60000);
    const s2 = createExecutionSession({} as never, 1, 60000);
    expect(s1.sessionId).not.toBe(s2.sessionId);
  });
});

describe("assertAlive", () => {
  it("does not throw for a live session", () => {
    const session = createExecutionSession({} as never, 1, 60000);
    expect(() => assertAlive(session)).not.toThrow();
  });

  it("throws for a cancelled session", () => {
    const session = createExecutionSession({} as never, 1, 60000);
    session.cancelled = true;
    expect(() => assertAlive(session)).toThrow("cancelled");
  });

  it("throws for a timed-out session", () => {
    const session = createExecutionSession({} as never, 1, 60000);
    session.deadlineMs = Date.now() - 1; // expired
    expect(() => assertAlive(session)).toThrow("timed out");
  });

  it("does not throw when deadline is 0 (no timeout)", () => {
    const session = createExecutionSession({} as never, 1, 0);
    expect(() => assertAlive(session)).not.toThrow();
  });
});

describe("releaseSession", () => {
  it("marks session as released", async () => {
    const closeFn = async () => {};
    const session = createExecutionSession({ close: closeFn } as never, 1, 60000);
    expect(session.released).toBe(false);
    await releaseSession(session);
    expect(session.released).toBe(true);
  });

  it("is idempotent", async () => {
    const session = createExecutionSession({ close: async () => {} } as never, 1, 60000);
    await releaseSession(session);
    await releaseSession(session); // Should not throw
    expect(session.released).toBe(true);
  });

  it("handles close() errors gracefully", async () => {
    const session = createExecutionSession(
      { close: async () => { throw new Error("already closed"); } } as never,
      1,
      60000
    );
    await releaseSession(session); // Should not throw
    expect(session.released).toBe(true);
  });
});

// ---------- Session Guard ----------

describe("runWithGuard", () => {
  it("runs the function", async () => {
    const result = await runWithGuard(async () => 42);
    expect(result).toBe(42);
  });

  it("allows single connection borrow", async () => {
    await runWithGuard(async () => {
      expect(() => markConnectionBorrowed()).not.toThrow();
    });
  });

  it("prevents nested connection borrow", async () => {
    await runWithGuard(async () => {
      markConnectionBorrowed();
      expect(() => markConnectionBorrowed()).toThrow("Nested connection");
    });
  });
});

describe("runWithExecutionSession", () => {
  it("makes session available via currentExecutionSession", async () => {
    const session = createExecutionSession({} as never, 1, 60000);
    await runWithExecutionSession(session, async () => {
      expect(currentExecutionSession()).toBe(session);
    });
  });

  it("returns undefined outside of session context", () => {
    expect(currentExecutionSession()).toBeUndefined();
  });
});

// ---------- Semaphore ----------

describe("semaphore", () => {
  beforeEach(() => resetSemaphores());

  it("acquires and releases slots", async () => {
    initSemaphores(2, 2);
    await acquireSlot(1);
    const stats = getSemaphoreStats();
    expect(stats.totalInUse).toBe(1);
    releaseSlot(1);
    const stats2 = getSemaphoreStats();
    expect(stats2.totalInUse).toBe(0);
  });

  it("blocks when global capacity is reached", async () => {
    initSemaphores(1, 1);
    await acquireSlot(1);

    let resolved = false;
    const p = acquireSlot(2).then(() => { resolved = true; });

    // Should not resolve immediately
    await new Promise((r) => setTimeout(r, 50));
    expect(resolved).toBe(false);

    releaseSlot(1);
    await p;
    expect(resolved).toBe(true);
  });

  it("respects per-user capacity", async () => {
    initSemaphores(10, 1);
    await acquireSlot(1);

    let resolved = false;
    const p = acquireSlot(1).then(() => { resolved = true; });

    await new Promise((r) => setTimeout(r, 50));
    expect(resolved).toBe(false);

    releaseSlot(1);
    await p;
    expect(resolved).toBe(true);
  });

  it("tracks per-user stats", async () => {
    initSemaphores(10, 2);
    await acquireSlot(1);
    await acquireSlot(1);

    const stats = getSemaphoreStats();
    const userStats = stats.perUser.get(1);
    expect(userStats).toBeTruthy();
    expect(userStats!.inUse).toBe(2);
    expect(userStats!.capacity).toBe(2);
  });
});
