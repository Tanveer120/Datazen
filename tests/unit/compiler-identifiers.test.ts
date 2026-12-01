import { describe, it, expect } from "vitest";
import {
  isValidIdentifier,
  quoteIdentifier,
  validateIdentifiers,
} from "../../apps/api/src/domain/compiler/identifiers.js";

describe("Identifiers", () => {
  describe("isValidIdentifier", () => {
    it("accepts valid identifiers", () => {
      expect(isValidIdentifier("NAME")).toBe(true);
      expect(isValidIdentifier("object_name")).toBe(true);
      expect(isValidIdentifier("_private")).toBe(true);
      expect(isValidIdentifier("col123")).toBe(true);
      expect(isValidIdentifier("CamelCase")).toBe(true);
    });

    it("rejects invalid identifiers", () => {
      expect(isValidIdentifier("")).toBe(false);
      expect(isValidIdentifier("123abc")).toBe(false);
      expect(isValidIdentifier("has space")).toBe(false);
      expect(isValidIdentifier("has-hyphen")).toBe(false);
      expect(isValidIdentifier("has.dot")).toBe(false);
      expect(isValidIdentifier("semi;colon")).toBe(false);
      expect(isValidIdentifier("DROP TABLE")).toBe(false);
    });

    it("rejects identifiers longer than 128", () => {
      expect(isValidIdentifier("a".repeat(128))).toBe(true);
      expect(isValidIdentifier("a".repeat(129))).toBe(false);
    });
  });

  describe("quoteIdentifier", () => {
    it("quotes valid identifiers", () => {
      expect(quoteIdentifier("NAME")).toBe('"NAME"');
      expect(quoteIdentifier("col123")).toBe('"COL123"');
    });

    it("throws for invalid identifiers", () => {
      expect(() => quoteIdentifier("DROP TABLE")).toThrow("Invalid identifier");
      expect(() => quoteIdentifier("123abc")).toThrow("Invalid identifier");
    });
  });

  describe("validateIdentifiers", () => {
    it("returns empty array for all valid", () => {
      expect(validateIdentifiers(["NAME", "col1", "_id"])).toEqual([]);
    });

    it("returns invalid identifiers", () => {
      expect(validateIdentifiers(["NAME", "has space", "ok"])).toEqual(["has space"]);
    });
  });
});
