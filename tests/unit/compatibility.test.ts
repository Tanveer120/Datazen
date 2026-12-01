import { describe, it, expect } from "vitest";
import {
  check,
  type ReportDefinitionMeta,
  type ColumnDef,
  type FilterFieldDef,
  type ParameterDef,
} from "../../apps/api/src/domain/compatibility.js";

// ---------- Helpers ----------

function makeDef(overrides: Partial<ReportDefinitionMeta> = {}): ReportDefinitionMeta {
  return {
    columns: [
      { columnKey: "ID", resultAlias: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true },
      { columnKey: "NAME", resultAlias: "NAME", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
      { columnKey: "STATUS", resultAlias: "STATUS", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
      { columnKey: "CREATED_AT", resultAlias: "CREATED_AT", dataxDataType: "DATE", isSelectable: true, isDefaultOutput: false, isSortable: true },
    ],
    filterFields: [
      { fieldKey: "STATUS", dataxDataType: "TEXT", isCaseInsensitive: true },
      { fieldKey: "NAME", dataxDataType: "TEXT", isCaseInsensitive: true },
    ],
    parameters: [
      { paramName: "P_DEPT", dataxDataType: "TEXT", isRequired: true, defaultValue: null },
      { paramName: "P_DATE", dataxDataType: "DATE", isRequired: false, defaultValue: "2024-01-01" },
    ],
    ...overrides,
  };
}

// ---------- Tests ----------

describe("compatibility engine", () => {
  describe("no changes", () => {
    it("returns COMPATIBLE when nothing changed", () => {
      const def = makeDef();
      const result = check(
        { P_DEPT: "SALES" },
        { type: "group", logic: "AND", children: [{ type: "condition", fieldKey: "STATUS", operator: "EQ", value: "ACTIVE" }] },
        [{ alias: "NAME", direction: "ASC" }],
        ["ID", "NAME", "STATUS"],
        def
      );
      expect(result.status).toBe("COMPATIBLE");
      expect(result.issues).toHaveLength(0);
    });

    it("returns COMPATIBLE for empty template", () => {
      const result = check(null, null, null, null, makeDef());
      expect(result.status).toBe("COMPATIBLE");
      expect(result.issues).toHaveLength(0);
    });
  });

  describe("column rules", () => {
    it("COLUMN_REMOVED → ERROR / INVALID", () => {
      const result = check(null, null, null, ["ID", "NAME", "NONEXISTENT"], makeDef());
      expect(result.status).toBe("INVALID");
      expect(result.issues).toHaveLength(1);
      expect(result.issues[0].rule).toBe("COLUMN_REMOVED");
      expect(result.issues[0].severity).toBe("ERROR");
      expect(result.repairedTemplate.selectedColumns).toEqual(["ID", "NAME"]);
    });

    it("COLUMN_RENAMED → WARNING / NEEDS_REVIEW with auto-repair", () => {
      const def = makeDef({
        columns: [
          { columnKey: "ID", resultAlias: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "NAME", resultAlias: "FULL_NAME", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "STATUS", resultAlias: "STATUS", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "CREATED_AT", resultAlias: "CREATED_AT", dataxDataType: "DATE", isSelectable: true, isDefaultOutput: false, isSortable: true },
        ],
      });
      const result = check(null, null, null, ["ID", "NAME", "STATUS"], def);
      expect(result.status).toBe("NEEDS_REVIEW");
      const renamed = result.issues.find((i) => i.rule === "COLUMN_RENAMED");
      expect(renamed).toBeDefined();
      expect(renamed!.autoRepair?.newValue).toBe("FULL_NAME");
      expect(result.repairedTemplate.selectedColumns).toContain("FULL_NAME");
      expect(result.repairedTemplate.selectedColumns).not.toContain("NAME");
    });

    it("duplicate aliases are deduplicated", () => {
      const result = check(null, null, null, ["ID", "ID", "NAME"], makeDef());
      expect(result.repairedTemplate.selectedColumns).toEqual(["ID", "NAME"]);
    });
  });

  describe("filter tree rules", () => {
    it("FILTER_FIELD_REMOVED → WARNING / strips condition", () => {
      const tree = {
        type: "group" as const,
        logic: "AND" as const,
        children: [
          { type: "condition" as const, fieldKey: "STATUS", operator: "EQ", value: "ACTIVE" },
          { type: "condition" as const, fieldKey: "DELETED_AT", operator: "IS_NULL", value: null },
        ],
      };
      const result = check(null, tree, null, null, makeDef());
      expect(result.status).toBe("NEEDS_REVIEW");
      expect(result.issues.some((i) => i.rule === "FILTER_FIELD_REMOVED")).toBe(true);

      const repaired = result.repairedTemplate.filterTree as { type: string; children: unknown[] };
      // Single remaining child gets collapsed to just the condition
      expect(repaired.type).toBe("condition");
      expect((repaired as { fieldKey: string }).fieldKey).toBe("STATUS");
    });

    it("removing all filter children returns null tree", () => {
      const tree = {
        type: "group" as const,
        logic: "AND" as const,
        children: [
          { type: "condition" as const, fieldKey: "MISSING1", operator: "EQ", value: "x" },
          { type: "condition" as const, fieldKey: "MISSING2", operator: "EQ", value: "y" },
        ],
      };
      const result = check(null, tree, null, null, makeDef());
      expect(result.repairedTemplate.filterTree).toBeNull();
    });

    it("nested filter groups are pruned correctly", () => {
      const tree = {
        type: "group" as const,
        logic: "AND" as const,
        children: [
          {
            type: "group" as const,
            logic: "OR" as const,
            children: [
              { type: "condition" as const, fieldKey: "STATUS", operator: "EQ", value: "ACTIVE" },
              { type: "condition" as const, fieldKey: "MISSING", operator: "EQ", value: "x" },
            ],
          },
        ],
      };
      const result = check(null, tree, null, null, makeDef());
      const repaired = result.repairedTemplate.filterTree as { type: string; fieldKey: string };
      expect(repaired.type).toBe("condition");
      expect(repaired.fieldKey).toBe("STATUS");
    });
  });

  describe("sort rules", () => {
    it("SORT_COLUMN_REMOVED → WARNING / strips sort entry", () => {
      const result = check(null, null, [{ alias: "NAME", direction: "ASC" }, { alias: "MISSING", direction: "DESC" }], null, makeDef());
      expect(result.status).toBe("NEEDS_REVIEW");
      expect(result.repairedTemplate.sorts).toEqual([{ alias: "NAME", direction: "ASC" }]);
    });

    it("SORT_COLUMN_RENAMED → INFO / auto-repairs alias", () => {
      const def = makeDef({
        columns: [
          { columnKey: "ID", resultAlias: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "NAME", resultAlias: "FULL_NAME", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "STATUS", resultAlias: "STATUS", dataxDataType: "TEXT", isSelectable: true, isDefaultOutput: true, isSortable: true },
          { columnKey: "CREATED_AT", resultAlias: "CREATED_AT", dataxDataType: "DATE", isSelectable: true, isDefaultOutput: false, isSortable: true },
        ],
      });
      const result = check(null, null, [{ alias: "NAME", direction: "ASC" }], null, def);
      expect(result.repairedTemplate.sorts).toEqual([{ alias: "FULL_NAME", direction: "ASC" }]);
    });

    it("removing all sorts returns null", () => {
      const result = check(null, null, [{ alias: "MISSING", direction: "ASC" }], null, makeDef());
      expect(result.repairedTemplate.sorts).toBeNull();
    });
  });

  describe("parameter rules", () => {
    it("PARAMETER_REMOVED → WARNING / drops value", () => {
      const result = check({ P_DEPT: "SALES", P_OLD: "value" }, null, null, null, makeDef());
      expect(result.status).toBe("NEEDS_REVIEW");
      expect(result.issues.some((i) => i.rule === "PARAMETER_REMOVED")).toBe(true);
      expect(result.repairedTemplate.parameters).toEqual({ P_DEPT: "SALES" });
    });

    it("all parameters removed returns null", () => {
      const result = check({ P_OLD: "x" }, null, null, null, makeDef());
      expect(result.repairedTemplate.parameters).toBeNull();
    });
  });

  describe("combined scenarios", () => {
    it("multiple issues produce correct status (highest severity wins)", () => {
      const tree = {
        type: "group" as const,
        logic: "AND" as const,
        children: [
          { type: "condition" as const, fieldKey: "MISSING_FIELD", operator: "EQ", value: "x" },
        ],
      };
      const result = check(
        { P_GONE: "value" },
        tree,
        [{ alias: "GONE_COL", direction: "ASC" }],
        ["ID", "GONE_COL"],
        makeDef()
      );
      // ERROR from COLUMN_REMOVED dominates
      expect(result.status).toBe("INVALID");
      expect(result.issues.length).toBeGreaterThanOrEqual(2);
    });

    it("only WARNING issues → NEEDS_REVIEW", () => {
      const result = check(
        { P_GONE: "value" },
        null,
        [{ alias: "GONE_COL", direction: "ASC" }],
        null,
        makeDef()
      );
      expect(result.status).toBe("NEEDS_REVIEW");
    });
  });
});
