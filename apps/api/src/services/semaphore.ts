/**
 * Concurrency Semaphore
 *
 * Limits the number of concurrent executions across the server.
 * Two semaphores: global (all executions) and per-user.
 * Uses a queue-based approach — callers wait until a slot is available.
 */

export interface SemaphoreStats {
  totalCapacity: number;
  totalInUse: number;
  totalWaiting: number;
  /** Per-user stats: userId → { capacity, inUse, waiting } */
  perUser: Map<number, { capacity: number; inUse: number; waiting: number }>;
}

class Semaphore {
  private readonly capacity: number;
  private inUse = 0;
  private waitQueue: Array<() => void> = [];

  constructor(capacity: number) {
    this.capacity = capacity;
  }

  async acquire(): Promise<void> {
    if (this.inUse < this.capacity) {
      this.inUse++;
      return;
    }
    return new Promise<void>((resolve) => {
      this.waitQueue.push(() => {
        this.inUse++;
        resolve();
      });
    });
  }

  release(): void {
    this.inUse--;
    const next = this.waitQueue.shift();
    if (next) next();
  }

  get inUseCount(): number {
    return this.inUse;
  }

  get waitingCount(): number {
    return this.waitQueue.length;
  }
}

// ---------- Global + per-user semaphores ----------

let globalSem: Semaphore | null = null;
const userSems = new Map<number, Semaphore>();
let globalCapacity = 10;
let perUserCapacity = 2;

export function initSemaphores(globalMax: number, perUserMax: number): void {
  globalCapacity = globalMax;
  perUserCapacity = perUserMax;
  globalSem = new Semaphore(globalMax);
}

export function resetSemaphores(): void {
  globalSem = null;
  userSems.clear();
}

export async function acquireSlot(userId: number): Promise<void> {
  if (!globalSem) initSemaphores(globalCapacity, perUserCapacity);

  await globalSem!.acquire();

  try {
    let userSem = userSems.get(userId);
    if (!userSem) {
      userSem = new Semaphore(perUserCapacity);
      userSems.set(userId, userSem);
    }
    await userSem.acquire();
  } catch (err) {
    // Release the global slot if the per-user acquisition fails, so the
    // global slot is never leaked.
    globalSem!.release();
    throw err;
  }
}

export function releaseSlot(userId: number): void {
  globalSem?.release();
  const userSem = userSems.get(userId);
  userSem?.release();
}

export function getSemaphoreStats(): SemaphoreStats {
  return {
    totalCapacity: globalCapacity,
    totalInUse: globalSem?.inUseCount ?? 0,
    totalWaiting: globalSem?.waitingCount ?? 0,
    perUser: new Map(
      Array.from(userSems.entries()).map(([uid, sem]) => [
        uid,
        { capacity: perUserCapacity, inUse: sem.inUseCount, waiting: sem.waitingCount },
      ])
    ),
  };
}
