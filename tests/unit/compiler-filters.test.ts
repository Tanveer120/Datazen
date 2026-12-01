import { describe, it, expect } from "vitest";
import { compileFilters, type FilterFieldMeta } from "../../apps/api/src/domain/compiler/filters.js";
import { BindMap } from "../../apps/api/src/domain/compiler/binds.js";
import type { FilterNode } from "../../apps/api/src/domain/compiler/filterTree.js";

const fields: FilterFieldMeta[] = [
  { fieldKey: "NAME", expression: '"NAME"', dataxDataType: "TEXT", isCaseInsensitive: false },
  { fieldKey: "AGE", expression: '"AGE"', dataxDataType: "NUMBER", isCaseInsensitive: false },
  { fieldKey: "STATUS", expression: '"STATUS"', dataxDataType: "TEXT", isCaseInsensitive: true },
];

describe("Filter Compiler", () => {
  it("returns null for empty tree", () => {
    const binds = new BindMap();
    expect(compileFilters(null, fields, binds)).toBeNull();
  });

  it("compiles simple EQ condition", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "NAME",
      operator: "EQ",
      value: "John",
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toBe('"NAME" = :NAME_0');
    expect(binds.toParams().NAME_0).toBe("John");
  });

  it("compiles IS_NULL condition (no bind)", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "NAME",
      operator: "IS_NULL",
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toBe('"NAME" IS NULL');
    expect(binds.size).toBe(0);
  });

  it("compiles BETWEEN with two binds", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "AGE",
      operator: "BETWEEN",
      value: 18,
      value2: 65,
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("BETWEEN");
    expect(sql).toContain("AND");
    expect(binds.size).toBe(2);
  });

  it("compiles AND group", () => {
    const tree: FilterNode = {
      type: "group",
      logic: "AND",
      children: [
        { type: "condition", fieldKey: "NAME", operator: "EQ", value: "John" },
        { type: "condition", fieldKey: "AGE", operator: "GT", value: 18 },
      ],
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("AND");
    expect(sql).toContain('"NAME" = :NAME_0');
    expect(sql).toContain('"AGE" > :AGE_1');
  });

  it("compiles OR group", () => {
    const tree: FilterNode = {
      type: "group",
      logic: "OR",
      children: [
        { type: "condition", fieldKey: "NAME", operator: "EQ", value: "John" },
        { type: "condition", fieldKey: "NAME", operator: "EQ", value: "Jane" },
      ],
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("OR");
  });

  it("wraps multi-condition groups in parentheses", () => {
    const tree: FilterNode = {
      type: "group",
      logic: "AND",
      children: [
        { type: "condition", fieldKey: "NAME", operator: "EQ", value: "John" },
        { type: "condition", fieldKey: "AGE", operator: "GT", value: 18 },
      ],
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql?.startsWith("(")).toBe(true);
    expect(sql?.endsWith(")")).toBe(true);
  });

  it("case-insensitive field wraps in UPPER()", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "STATUS",
      operator: "EQ",
      value: "active",
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("UPPER(");
    expect(binds.toParams().STATUS_0).toBe("ACTIVE");
  });

  it("skips unknown field keys", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "UNKNOWN_FIELD",
      operator: "EQ",
      value: "test",
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toBeNull();
  });

  it("LIKE wraps value in wildcards", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "NAME",
      operator: "LIKE",
      value: "test",
    };
    const binds = new BindMap();
    compileFilters(tree, fields, binds);
    expect(binds.toParams().NAME_0).toBe("%test%");
  });

  it("IN compiles to IN clause with array", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "NAME",
      operator: "IN",
      value: ["John", "Jane"],
    };
    const binds = new BindMap();
    const sql = compileFilters(tree, fields, binds);
    expect(sql).toContain("IN (");
    const params = binds.toParams();
    const key = Object.keys(params).find((k) => k.startsWith("NAME_"))!;
    expect(params[key]).toEqual(["John", "Jane"]);
  });
});
