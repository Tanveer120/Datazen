import { describe, it, expect } from "vitest";
import { buildProjection, buildCountProjection } from "../../apps/api/src/domain/compiler/projection.js";
import type { ColumnMeta } from "../../apps/api/src/domain/compiler/projection.js";

const columns: ColumnMeta[] = [
  { resultAlias: "NAME", isSelectable: true, isDefaultOutput: true, dataxDataType: "TEXT" },
  { resultAlias: "AGE", isSelectable: true, isDefaultOutput: true, dataxDataType: "NUMBER" },
  { resultAlias: "SALARY", isSelectable: true, isDefaultOutput: false, dataxDataType: "NUMBER" },
  { resultAlias: "SECRET", isSelectable: false, isDefaultOutput: false, dataxDataType: "TEXT" },
];

describe("Projection", () => {
  it("returns default output columns when no selection", () => {
    const result = buildProjection(columns);
    expect(result).toHaveLength(2);
    expect(result[0]).toContain('"NAME"');
    expect(result[1]).toContain('"AGE"');
  });

  it("returns selected columns when specified", () => {
    const result = buildProjection(columns, ["NAME", "SALARY"]);
    expect(result).toHaveLength(2);
    expect(result[0]).toContain('"NAME"');
    expect(result[1]).toContain('"SALARY"');
  });

  it("excludes non-selectable columns", () => {
    const result = buildProjection(columns, ["NAME", "SECRET"]);
    expect(result).toHaveLength(1);
    expect(result[0]).toContain('"NAME"');
  });

  it("ignores unknown aliases", () => {
    const result = buildProjection(columns, ["NAME", "UNKNOWN"]);
    expect(result).toHaveLength(1);
  });

  it("returns empty array when selection is empty", () => {
    const result = buildProjection(columns, []);
    expect(result).toHaveLength(0);
  });

  it("buildCountProjection returns COUNT(*)", () => {
    expect(buildCountProjection()).toBe('COUNT(*) AS "TOTAL"');
  });
});
