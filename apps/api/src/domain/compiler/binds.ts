/**
 * Bind Map
 *
 * Generates unique bind parameter names and collects values.
 * Every user-supplied value flows through here — never into SQL text.
 */

export class BindMap {
  private readonly binds: Record<string, unknown> = {};
  private counter = 0;

  /** Register a value and return the generated bind name */
  add(prefix: string, value: unknown): string {
    const name = `${prefix}_${this.counter++}`;
    this.binds[name] = value;
    return name;
  }

  /** Register an IN-list as a single bind (array value for oracledb) */
  addList(prefix: string, values: unknown[]): string {
    const name = `${prefix}_${this.counter++}`;
    this.binds[name] = values;
    return name;
  }

  /** Register a BETWEEN pair via a base name — binds `${base}_lo` and `${base}_hi` */
  addBetween(prefix: string, lo: unknown, hi: unknown): string {
    const base = `${prefix}_${this.counter++}`;
    this.binds[`${base}_lo`] = lo;
    this.binds[`${base}_hi`] = hi;
    return base;
  }

  /** Merge external bindings (e.g. admin parameters + pagination) */
  merge(extra: Record<string, unknown>): void {
    Object.assign(this.binds, extra);
  }

  /** Get the final bind params object for oracledb */
  toParams(): Record<string, unknown> {
    return { ...this.binds };
  }

  /** Get the current number of registered binds */
  get size(): number {
    return Object.keys(this.binds).length;
  }
}
