import { describe, it, expect } from "vitest";
import { BindMap } from "../../apps/api/src/domain/compiler/binds.js";

describe("BindMap", () => {
  it("generates unique bind names", () => {
    const binds = new BindMap();
    const b1 = binds.add("field", "value1");
    const b2 = binds.add("field", "value2");
    expect(b1).toBe("field_0");
    expect(b2).toBe("field_1");
    expect(b1).not.toBe(b2);
  });

  it("stores values correctly", () => {
    const binds = new BindMap();
    binds.add("name", "John");
    binds.add("age", 30);
    const params = binds.toParams();
    expect(params.name_0).toBe("John");
    expect(params.age_1).toBe(30);
  });

  it("addList stores arrays", () => {
    const binds = new BindMap();
    const name = binds.addList("ids", [1, 2, 3]);
    expect(name).toMatch(/^ids_/);
    expect(binds.toParams()[name]).toEqual([1, 2, 3]);
  });

  it("addBetween registers _lo and _hi bind names", () => {
    const binds = new BindMap();
    const base = binds.addBetween("date", "2024-01-01", "2024-12-31");
    const params = binds.toParams();
    expect(params[`${base}_lo`]).toBe("2024-01-01");
    expect(params[`${base}_hi`]).toBe("2024-12-31");
  });

  it("merge adds external binds", () => {
    const binds = new BindMap();
    binds.add("local", "value");
    binds.merge({ external: "data" });
    const params = binds.toParams();
    expect(params.local_0).toBe("value");
    expect(params.external).toBe("data");
  });

  it("size tracks count", () => {
    const binds = new BindMap();
    expect(binds.size).toBe(0);
    binds.add("a", 1);
    expect(binds.size).toBe(1);
    binds.add("b", 2);
    expect(binds.size).toBe(2);
  });
});
