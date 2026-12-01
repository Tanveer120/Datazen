import { describe, it, expect } from "vitest";
import { compileSort } from "../../apps/api/src/domain/compiler/sort.js";

describe("Sort Compiler", () => {
  const allowedAliases = new Set(["NAME", "AGE", "SALARY"]);

  it("returns null for empty sorts", () => {
    expect(compileSort([], allowedAliases)).toBeNull();
    expect(compileSort(undefined, allowedAliases)).toBeNull();
  });

  it("compiles single sort", () => {
    const result = compileSort([{ alias: "NAME", direction: "ASC" }], allowedAliases);
    expect(result).toBe('"NAME" ASC');
  });

  it("compiles multiple sorts", () => {
    const result = compileSort(
      [
        { alias: "AGE", direction: "DESC" },
        { alias: "NAME", direction: "ASC" },
      ],
      allowedAliases
    );
    expect(result).toBe('"AGE" DESC, "NAME" ASC');
  });

  it("ignores unknown aliases", () => {
    const result = compileSort(
      [
        { alias: "UNKNOWN", direction: "ASC" },
        { alias: "NAME", direction: "ASC" },
      ],
      allowedAliases
    );
    expect(result).toBe('"NAME" ASC');
  });

  it("ignores invalid identifiers", () => {
    const result = compileSort(
      [{ alias: "has space", direction: "ASC" }],
      allowedAliases
    );
    expect(result).toBeNull();
  });
});
