import { describe, it, expect } from "vitest";
import { assertNoLiterals, assertFieldKeysExist } from "../../apps/api/src/domain/compiler/assertions.js";
import type { FilterNode } from "../../apps/api/src/domain/compiler/filterTree.js";
import type { FilterFieldMeta } from "../../apps/api/src/domain/compiler/filters.js";

describe("Assertions", () => {
  describe("assertNoLiterals", () => {
    it("passes for clean SQL", () => {
      expect(() => assertNoLiterals('SELECT * FROM "TEST"')).not.toThrow();
    });

    it("rejects DROP TABLE", () => {
      expect(() => assertNoLiterals('DROP TABLE users')).toThrow();
    });

    it("rejects UNION SELECT", () => {
      expect(() => assertNoLiterals('SELECT 1 UNION SELECT 2')).toThrow();
    });

    it("rejects INSERT", () => {
      expect(() => assertNoLiterals('INSERT INTO users VALUES (1)')).toThrow();
    });

    it("rejects DELETE", () => {
      expect(() => assertNoLiterals('DELETE FROM users')).toThrow();
    });

    it("rejects UPDATE", () => {
      expect(() => assertNoLiterals('UPDATE users SET name = 1')).toThrow();
    });

    it("rejects UTL_HTTP", () => {
      expect(() => assertNoLiterals('SELECT UTL_HTTP.REQUEST FROM dual')).toThrow();
    });
  });

  describe("assertFieldKeysExist", () => {
    const fields: FilterFieldMeta[] = [
      { fieldKey: "NAME", expression: '"NAME"', dataxDataType: "TEXT", isCaseInsensitive: false },
      { fieldKey: "AGE", expression: '"AGE"', dataxDataType: "NUMBER", isCaseInsensitive: false },
    ];

    it("passes for valid tree", () => {
      const tree: FilterNode = {
        type: "condition",
        fieldKey: "NAME",
        operator: "EQ",
        value: "test",
      };
      expect(() => assertFieldKeysExist(tree, fields)).not.toThrow();
    });

    it("passes for null tree", () => {
      expect(() => assertFieldKeysExist(null, fields)).not.toThrow();
    });

    it("throws for unknown field key", () => {
      const tree: FilterNode = {
        type: "condition",
        fieldKey: "UNKNOWN",
        operator: "EQ",
        value: "test",
      };
      expect(() => assertFieldKeysExist(tree, fields)).toThrow("UNKNOWN");
    });

    it("validates nested group children", () => {
      const tree: FilterNode = {
        type: "group",
        logic: "AND",
        children: [
          { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" },
          { type: "condition", fieldKey: "HACK", operator: "EQ", value: "test" },
        ],
      };
      expect(() => assertFieldKeysExist(tree, fields)).toThrow("HACK");
    });
  });
});
