import { describe, it, expect } from "vitest";
import {
  OPERATORS,
  getOperator,
  isSupportedOperator,
  getDefaultOperators,
  allOperatorCodes,
} from "../../apps/api/src/domain/compiler/operators.js";
import { DataType } from "@datazen/shared";

describe("Operator Catalogue", () => {
  it("should have all expected operators", () => {
    const expected = [
      "EQ", "NE", "LT", "GT", "LE", "GE",
      "LIKE", "NOT_LIKE", "IN", "NOT_IN",
      "IS_NULL", "IS_NOT_NULL", "BETWEEN",
      "CONTAINS", "STARTS_WITH", "ENDS_WITH",
    ];
    expect(allOperatorCodes()).toEqual(expect.arrayContaining(expected));
    expect(allOperatorCodes()).toHaveLength(expected.length);
  });

  it("getOperator returns operator definition", () => {
    const op = getOperator("EQ");
    expect(op).toBeDefined();
    expect(op!.code).toBe("EQ");
    expect(op!.label).toBe("Equals");
    expect(op!.arity).toBe("unary");
  });

  it("getOperator returns undefined for unknown code", () => {
    expect(getOperator("UNKNOWN")).toBeUndefined();
  });

  it("EQ generates correct SQL", () => {
    const op = getOperator("EQ")!;
    expect(op.sqlTemplate('"COL"', "b0")).toBe('"COL" = :b0');
  });

  it("LIKE generates correct SQL with wildcard wrapping", () => {
    const op = getOperator("LIKE")!;
    expect(op.sqlTemplate('"COL"', "b0")).toBe('"COL" LIKE :b0 ESCAPE \'\\\'');
  });

  it("IS_NULL generates correct SQL (no bind)", () => {
    const op = getOperator("IS_NULL")!;
    expect(op.sqlTemplate('"COL"', "")).toBe('"COL" IS NULL');
  });

  it("BETWEEN generates correct SQL with two binds", () => {
    const op = getOperator("BETWEEN")!;
    expect(op.sqlTemplate('"COL"', "b0")).toBe('"COL" BETWEEN :b0_lo AND :b0_hi');
  });

  it("IN generates correct SQL", () => {
    const op = getOperator("IN")!;
    expect(op.sqlTemplate('"COL"', "b0")).toBe('"COL" IN (:b0)');
  });

  it("isSupportedOperator checks data type compatibility", () => {
    expect(isSupportedOperator("EQ", DataType.TEXT)).toBe(true);
    expect(isSupportedOperator("EQ", DataType.NUMBER)).toBe(true);
    expect(isSupportedOperator("EQ", DataType.CLOB)).toBe(true);
    expect(isSupportedOperator("LIKE", DataType.NUMBER)).toBe(false);
    expect(isSupportedOperator("LIKE", DataType.TEXT)).toBe(true);
    expect(isSupportedOperator("BETWEEN", DataType.TEXT)).toBe(false);
    expect(isSupportedOperator("BETWEEN", DataType.NUMBER)).toBe(true);
  });

  it("getDefaultOperators returns type-appropriate operators", () => {
    const textOps = getDefaultOperators(DataType.TEXT);
    expect(textOps).toContain("EQ");
    expect(textOps).toContain("LIKE");
    expect(textOps).toContain("IS_NULL");
    expect(textOps).not.toContain("BETWEEN");

    const numberOps = getDefaultOperators(DataType.NUMBER);
    expect(numberOps).toContain("LT");
    expect(numberOps).toContain("GT");
    expect(numberOps).toContain("BETWEEN");
    expect(numberOps).not.toContain("LIKE");
  });
});
