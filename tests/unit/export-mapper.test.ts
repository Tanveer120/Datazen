import { describe, it, expect } from "vitest";

// Test the cell value mapping logic (extracted from exportService)

function mapCellValue(val: unknown, dataType?: string): string | number | Date | null {
  if (val === null || val === undefined) return null;

  if (typeof val === "object" && typeof (val as Record<string, unknown>).getData === "function") {
    return "[LOB]";
  }

  switch (dataType) {
    case "NUMBER": {
      if (typeof val === "number") return val;
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    }
    case "DATE":
    case "TIMESTAMP": {
      if (val instanceof Date) return val;
      if (typeof val === "string" || typeof val === "number") {
        const d = new Date(val);
        return Number.isFinite(d.getTime()) ? d : null;
      }
      return null;
    }
    default: {
      return String(val);
    }
  }
}

describe("mapCellValue", () => {
  describe("null/undefined handling", () => {
    it("returns null for null", () => {
      expect(mapCellValue(null)).toBeNull();
    });

    it("returns null for undefined", () => {
      expect(mapCellValue(undefined)).toBeNull();
    });
  });

  describe("LOB handling", () => {
    it("returns [LOB] for Lob-like objects", () => {
      const lob = { getData: async () => "content" };
      expect(mapCellValue(lob, "CLOB")).toBe("[LOB]");
    });
  });

  describe("NUMBER type", () => {
    it("passes through numbers", () => {
      expect(mapCellValue(42, "NUMBER")).toBe(42);
    });

    it("parses numeric strings", () => {
      expect(mapCellValue("3.14", "NUMBER")).toBeCloseTo(3.14);
    });

    it("parses negative numbers", () => {
      expect(mapCellValue("-100", "NUMBER")).toBe(-100);
    });

    it("returns null for non-numeric strings", () => {
      expect(mapCellValue("abc", "NUMBER")).toBeNull();
    });

    it("parses zero", () => {
      expect(mapCellValue("0", "NUMBER")).toBe(0);
    });
  });

  describe("DATE/TIMESTAMP type", () => {
    it("passes through Date objects", () => {
      const d = new Date("2024-06-15");
      expect(mapCellValue(d, "DATE")).toBe(d);
    });

    it("parses ISO date strings", () => {
      const result = mapCellValue("2024-01-15", "DATE");
      expect(result).toBeInstanceOf(Date);
      expect((result as Date).getFullYear()).toBe(2024);
    });

    it("parses timestamp strings", () => {
      const result = mapCellValue("2024-06-15T10:30:00Z", "TIMESTAMP");
      expect(result).toBeInstanceOf(Date);
    });

    it("returns null for invalid dates", () => {
      expect(mapCellValue("not-a-date", "DATE")).toBeNull();
    });
  });

  describe("TEXT/default type", () => {
    it("converts strings to string", () => {
      expect(mapCellValue("hello", "TEXT")).toBe("hello");
    });

    it("converts numbers to string", () => {
      expect(mapCellValue(42, "TEXT")).toBe("42");
    });

    it("converts booleans to string", () => {
      expect(mapCellValue(true, "TEXT")).toBe("true");
    });

    it("converts objects to string", () => {
      expect(mapCellValue({ foo: 1 }, "TEXT")).toBe("[object Object]");
    });
  });
});
