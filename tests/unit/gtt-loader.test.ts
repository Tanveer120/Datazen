import { describe, it, expect } from "vitest";
import { parseInputText, coerceValue } from "../../apps/api/src/oracle/gtt.js";

describe("parseInputText", () => {
  it("splits on newlines", () => {
    expect(parseInputText("a\nb\nc")).toEqual(["a", "b", "c"]);
  });

  it("splits on commas", () => {
    expect(parseInputText("a,b,c")).toEqual(["a", "b", "c"]);
  });

  it("splits on semicolons", () => {
    expect(parseInputText("a;b;c")).toEqual(["a", "b", "c"]);
  });

  it("splits on tabs", () => {
    expect(parseInputText("a\tb\tc")).toEqual(["a", "b", "c"]);
  });

  it("handles mixed separators", () => {
    expect(parseInputText("a, b\nc; d")).toEqual(["a", "b", "c", "d"]);
  });

  it("trims whitespace", () => {
    expect(parseInputText("  a  ,  b  ")).toEqual(["a", "b"]);
  });

  it("filters empty strings", () => {
    expect(parseInputText("a\n\nb\n\n")).toEqual(["a", "b"]);
  });

  it("returns empty array for empty input", () => {
    expect(parseInputText("")).toEqual([]);
  });

  it("returns empty array for whitespace only", () => {
    expect(parseInputText("   \n  \t  ")).toEqual([]);
  });

  it("handles single value", () => {
    expect(parseInputText("hello")).toEqual(["hello"]);
  });

  it("handles Windows line endings", () => {
    expect(parseInputText("a\r\nb\r\nc")).toEqual(["a", "b", "c"]);
  });
});

describe("coerceValue", () => {
  describe("TEXT type", () => {
    it("returns string as-is", () => {
      expect(coerceValue("hello", "TEXT")).toBe("hello");
    });

    it("returns null for empty string", () => {
      expect(coerceValue("", "TEXT")).toBeNull();
    });

    it("returns null for null", () => {
      expect(coerceValue(null as unknown as string, "TEXT")).toBeNull();
    });
  });

  describe("NUMBER type", () => {
    it("parses integer strings", () => {
      expect(coerceValue("42", "NUMBER")).toBe(42);
    });

    it("parses decimal strings", () => {
      expect(coerceValue("3.14", "NUMBER")).toBeCloseTo(3.14);
    });

    it("parses negative numbers", () => {
      expect(coerceValue("-5", "NUMBER")).toBe(-5);
    });

    it("returns null for non-numeric strings", () => {
      expect(coerceValue("abc", "NUMBER")).toBeNull();
    });

    it("returns null for empty string", () => {
      expect(coerceValue("", "NUMBER")).toBeNull();
    });

    it("parses zero", () => {
      expect(coerceValue("0", "NUMBER")).toBe(0);
    });
  });

  describe("DATE type", () => {
    it("parses ISO date strings", () => {
      const result = coerceValue("2024-01-15", "DATE");
      expect(result).toBeInstanceOf(Date);
      expect((result as Date).getFullYear()).toBe(2024);
    });

    it("parses full datetime strings", () => {
      const result = coerceValue("2024-06-15T10:30:00Z", "DATE");
      expect(result).toBeInstanceOf(Date);
    });

    it("returns null for invalid dates", () => {
      expect(coerceValue("not-a-date", "DATE")).toBeNull();
    });

    it("returns null for empty string", () => {
      expect(coerceValue("", "DATE")).toBeNull();
    });
  });
});
