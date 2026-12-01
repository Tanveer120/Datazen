import { describe, it, expect } from "vitest";
import { compile, type CompileInput } from "../../apps/api/src/domain/compiler/index.js";
import type { FilterNode } from "../../apps/api/src/domain/compiler/filterTree.js";

describe("Compiler Pipeline (Integration)", () => {
  const baseInput: CompileInput = {
    adminSql: 'SELECT "NAME", "AGE", "STATUS" FROM "USERS"',
    filterMode: "WRAP",
    columns: [
      { resultAlias: "NAME", isSelectable: true, isDefaultOutput: true, dataxDataType: "TEXT" },
      { resultAlias: "AGE", isSelectable: true, isDefaultOutput: true, dataxDataType: "NUMBER" },
      { resultAlias: "STATUS", isSelectable: true, isDefaultOutput: false, dataxDataType: "TEXT" },
    ],
    filterFields: [
      { fieldKey: "NAME", expression: '"NAME"', dataxDataType: "TEXT", isCaseInsensitive: false },
      { fieldKey: "AGE", expression: '"AGE"', dataxDataType: "NUMBER", isCaseInsensitive: false },
      { fieldKey: "STATUS", expression: '"STATUS"', dataxDataType: "TEXT", isCaseInsensitive: true },
    ],
    page: 1,
    pageSize: 50,
  };

  it("produces valid SQL for empty filters", () => {
    const result = compile(baseInput);
    expect(result.sql).toContain("SELECT");
    expect(result.sql).toContain("OFFSET");
    expect(result.sql).toContain("FETCH NEXT");
    expect(result.countSql).toContain("COUNT(*)");
  });

  it("produces valid SQL with filter tree", () => {
    const filterTree: FilterNode = {
      type: "group",
      logic: "AND",
      children: [
        { type: "condition", fieldKey: "NAME", operator: "EQ", value: "John" },
        { type: "condition", fieldKey: "AGE", operator: "GT", value: 18 },
      ],
    };
    const result = compile({ ...baseInput, filterTree });
    expect(result.sql).toContain('"NAME" = :NAME_0');
    expect(result.sql).toContain('"AGE" > :AGE_1');
    expect(result.filterSql).toContain("AND");
  });

  it("produces valid SQL with sort", () => {
    const result = compile({
      ...baseInput,
      sorts: [{ alias: "AGE", direction: "DESC" }],
    });
    expect(result.sql).toContain('"AGE" DESC');
    expect(result.sortSql).toBe('"AGE" DESC');
  });

  it("produces valid SQL with selected columns", () => {
    const result = compile({
      ...baseInput,
      selectedColumns: ["NAME"],
    });
    // Outer SELECT should only project NAME
    const outerSelect = result.sql.split("FROM (")[0];
    expect(outerSelect).toContain('"NAME"');
    expect(outerSelect).not.toContain('"AGE"');
  });

  it("merges admin binds", () => {
    const result = compile({
      ...baseInput,
      adminBinds: { P_OWNER: "RPTAPP" },
    });
    expect(result.bindParams.P_OWNER).toBe("RPTAPP");
    expect(result.bindParams.dx_offset).toBe(0);
    expect(result.bindParams.dx_limit).toBe(50);
  });

  it("correctly computes pagination for page 2", () => {
    const result = compile({ ...baseInput, page: 2, pageSize: 25 });
    expect(result.bindParams.dx_offset).toBe(25);
    expect(result.bindParams.dx_limit).toBe(25);
  });

  it("rejects filter tree with unknown field keys", () => {
    const filterTree: FilterNode = {
      type: "condition",
      fieldKey: "HACKED_FIELD",
      operator: "EQ",
      value: "test",
    };
    expect(() => compile({ ...baseInput, filterTree })).toThrow("HACKED_FIELD");
  });

  it("PLACEHOLDER mode with placeholder token injects filters inside", () => {
    const result = compile({
      ...baseInput,
      adminSql: 'SELECT "NAME", "AGE", "STATUS" FROM "USERS" /* DATAX_FILTERS */',
      filterMode: "PLACEHOLDER",
      filterTree: {
        type: "condition",
        fieldKey: "NAME",
        operator: "EQ",
        value: "John",
      },
    });
    // In PLACEHOLDER mode, filters are injected inside the admin SQL
    expect(result.sql).toContain('"NAME" = :NAME_0');
  });

  it("PLACEHOLDER mode without placeholder appends filter to outer WHERE", () => {
    const result = compile({
      ...baseInput,
      filterMode: "PLACEHOLDER",
      filterTree: {
        type: "condition",
        fieldKey: "NAME",
        operator: "EQ",
        value: "John",
      },
    });
    // Without token, filter goes to outer WHERE
    expect(result.sql).toContain('"NAME" = :NAME_0');
    expect(result.bindParams.NAME_0).toBe("John");
  });
});
