import { describe, it, expect } from "vitest";

// Test the injectLargeInputMarkers logic (extracted from useRunnerStore)

interface FilterCondition {
  type: "condition";
  fieldKey: string;
  operator: string;
  value?: unknown;
  value2?: unknown;
}

interface FilterGroup {
  type: "group";
  logic: "AND" | "OR";
  children: (FilterCondition | FilterGroup)[];
}

type FilterNode = FilterCondition | FilterGroup;

function injectLargeInputMarkers(
  node: FilterNode,
  largeInputs: Record<string, string[]>
): FilterNode {
  if (node.type === "condition") {
    const vals = largeInputs[node.fieldKey];
    if (vals && vals.length > 0 && (node.operator === "IN" || node.operator === "NOT_IN")) {
      return { ...node, value: ["__LARGE_INPUT__"] };
    }
    return node;
  }
  return {
    ...node,
    children: node.children.map((c) => injectLargeInputMarkers(c, largeInputs)),
  };
}

describe("injectLargeInputMarkers", () => {
  it("replaces IN condition value with __LARGE_INPUT__", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "owner",
      operator: "IN",
      value: ["SCOTT", "HR"],
    };
    const result = injectLargeInputMarkers(tree, { owner: ["SCOTT", "HR", "ADMIN"] });
    expect(result.type).toBe("condition");
    if (result.type === "condition") {
      expect(result.value).toEqual(["__LARGE_INPUT__"]);
    }
  });

  it("replaces NOT_IN condition value with __LARGE_INPUT__", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "status",
      operator: "NOT_IN",
      value: ["ACTIVE"],
    };
    const result = injectLargeInputMarkers(tree, { status: ["INACTIVE", "PENDING"] });
    if (result.type === "condition") {
      expect(result.value).toEqual(["__LARGE_INPUT__"]);
    }
  });

  it("does not modify non-IN operators", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "owner",
      operator: "EQ",
      value: "SCOTT",
    };
    const result = injectLargeInputMarkers(tree, { owner: ["SCOTT"] });
    if (result.type === "condition") {
      expect(result.value).toBe("SCOTT");
    }
  });

  it("does not modify conditions without large inputs", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "owner",
      operator: "IN",
      value: ["SCOTT"],
    };
    const result = injectLargeInputMarkers(tree, {});
    if (result.type === "condition") {
      expect(result.value).toEqual(["SCOTT"]);
    }
  });

  it("recursively processes nested groups", () => {
    const tree: FilterNode = {
      type: "group",
      logic: "AND",
      children: [
        {
          type: "condition",
          fieldKey: "owner",
          operator: "IN",
          value: ["SCOTT"],
        },
        {
          type: "group",
          logic: "OR",
          children: [
            {
              type: "condition",
              fieldKey: "status",
              operator: "NOT_IN",
              value: ["ACTIVE"],
            },
          ],
        },
      ],
    };

    const result = injectLargeInputMarkers(tree, {
      owner: ["A", "B"],
      status: ["C", "D"],
    });

    expect(result.type).toBe("group");
    if (result.type === "group") {
      const c0 = result.children[0] as FilterCondition;
      expect(c0.value).toEqual(["__LARGE_INPUT__"]);
      const innerGroup = result.children[1] as FilterGroup;
      const c1 = innerGroup.children[0] as FilterCondition;
      expect(c1.value).toEqual(["__LARGE_INPUT__"]);
    }
  });

  it("handles empty large inputs gracefully", () => {
    const tree: FilterNode = {
      type: "condition",
      fieldKey: "owner",
      operator: "IN",
      value: ["SCOTT"],
    };
    const result = injectLargeInputMarkers(tree, { owner: [] });
    if (result.type === "condition") {
      expect(result.value).toEqual(["SCOTT"]);
    }
  });
});
