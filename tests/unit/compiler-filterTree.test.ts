import { describe, it, expect } from "vitest";
import {
  pruneTree,
  validateTree,
  authorizeTree,
  FilterTreeSchema,
  type FilterNode,
  type FilterGroup,
} from "../../apps/api/src/domain/compiler/filterTree.js";

describe("Filter Tree", () => {
  describe("pruneTree", () => {
    it("returns null for null input", () => {
      expect(pruneTree(null)).toBeNull();
      expect(pruneTree(undefined)).toBeNull();
    });

    it("keeps valid conditions", () => {
      const node: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" };
      expect(pruneTree(node)).toEqual(node);
    });

    it("removes conditions with empty value (non-nullary)", () => {
      const node: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ", value: "" };
      expect(pruneTree(node)).toBeNull();
    });

    it("keeps IS_NULL even without value", () => {
      const node: FilterNode = { type: "condition", fieldKey: "NAME", operator: "IS_NULL" };
      expect(pruneTree(node)).toEqual(node);
    });

    it("removes empty groups", () => {
      const node: FilterGroup = { type: "group", logic: "AND", children: [] };
      expect(pruneTree(node)).toBeNull();
    });

    it("collapses single-child groups", () => {
      const child: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" };
      const group: FilterGroup = { type: "group", logic: "AND", children: [child] };
      expect(pruneTree(group)).toEqual(child);
    });

    it("prunes children recursively", () => {
      const group: FilterGroup = {
        type: "group",
        logic: "AND",
        children: [
          { type: "condition", fieldKey: "NAME", operator: "EQ", value: "" },
          { type: "condition", fieldKey: "AGE", operator: "GT", value: 18 },
        ],
      };
      const result = pruneTree(group);
      expect(result).not.toBeNull();
      expect(result!.type).toBe("condition");
      expect((result as FilterNode).fieldKey).toBe("AGE");
    });
  });

  describe("validateTree", () => {
    const allowed = new Set(["NAME", "AGE"]);

    it("returns empty for valid tree", () => {
      const tree: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" };
      expect(validateTree(tree, allowed)).toEqual([]);
    });

    it("returns error for unknown field", () => {
      const tree: FilterNode = { type: "condition", fieldKey: "HACK", operator: "EQ", value: "test" };
      const errors = validateTree(tree, allowed);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain("HACK");
    });

    it("returns error for missing value (non-nullary)", () => {
      const tree: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ" };
      const errors = validateTree(tree, allowed);
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toContain("requires a value");
    });

    it("validates nested groups", () => {
      const tree: FilterGroup = {
        type: "group",
        logic: "AND",
        children: [
          { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" },
          { type: "condition", fieldKey: "BAD", operator: "EQ", value: "test" },
        ],
      };
      const errors = validateTree(tree, allowed);
      expect(errors.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("authorizeTree", () => {
    const allowed = new Set(["NAME", "AGE"]);

    it("keeps authorized conditions", () => {
      const tree: FilterNode = { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" };
      expect(authorizeTree(tree, allowed)).toEqual(tree);
    });

    it("removes unauthorized conditions", () => {
      const tree: FilterNode = { type: "condition", fieldKey: "SECRET", operator: "EQ", value: "test" };
      expect(authorizeTree(tree, allowed)).toBeNull();
    });

    it("filters groups", () => {
      const tree: FilterGroup = {
        type: "group",
        logic: "AND",
        children: [
          { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" },
          { type: "condition", fieldKey: "SECRET", operator: "EQ", value: "test" },
        ],
      };
      const result = authorizeTree(tree, allowed);
      expect(result).not.toBeNull();
      expect(result!.type).toBe("condition");
    });
  });

  describe("FilterTreeSchema (Zod)", () => {
    it("accepts valid condition", () => {
      const result = FilterTreeSchema.safeParse({
        type: "condition",
        fieldKey: "NAME",
        operator: "EQ",
        value: "test",
      });
      expect(result.success).toBe(true);
    });

    it("rejects invalid operator", () => {
      const result = FilterTreeSchema.safeParse({
        type: "condition",
        fieldKey: "NAME",
        operator: "INVALID",
        value: "test",
      });
      expect(result.success).toBe(false);
    });

    it("accepts valid group", () => {
      const result = FilterTreeSchema.safeParse({
        type: "group",
        logic: "AND",
        children: [
          { type: "condition", fieldKey: "NAME", operator: "EQ", value: "test" },
        ],
      });
      expect(result.success).toBe(true);
    });

    it("rejects invalid logic", () => {
      const result = FilterTreeSchema.safeParse({
        type: "group",
        logic: "NAND",
        children: [],
      });
      expect(result.success).toBe(false);
    });
  });
});
