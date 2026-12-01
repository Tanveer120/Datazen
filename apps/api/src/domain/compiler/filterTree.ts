/**
 * Filter Tree Model
 *
 * Zod-validated discriminated union for user-submitted filter trees.
 * A FilterTree is either a single condition or a group containing children.
 *
 * Security:
 *  - fieldKey references are validated against metadata at compile time
 *  - Values are never interpolated into SQL — always bound
 */

import { z } from "zod";
import { allOperatorCodes } from "./operators.js";

// ---------- Schemas ----------

const operatorCodes = allOperatorCodes() as [string, ...string[]];

export const FilterConditionSchema = z.object({
  type: z.literal("condition"),
  fieldKey: z.string().min(1).max(128),
  operator: z.enum(operatorCodes),
  value: z.unknown().optional(),
  value2: z.unknown().optional(),
});

export type FilterCondition = z.infer<typeof FilterConditionSchema>;

export const FilterGroupSchema: z.ZodType<FilterGroup> = z.lazy(() =>
  z.object({
    type: z.literal("group"),
    logic: z.enum(["AND", "OR"]),
    children: z.array(z.union([FilterConditionSchema, FilterGroupSchema])),
  })
);

export interface FilterGroup {
  type: "group";
  logic: "AND" | "OR";
  children: FilterNode[];
}

export type FilterNode = FilterCondition | FilterGroup;

export const FilterTreeSchema = z.union([FilterConditionSchema, FilterGroupSchema]);

// ---------- Pruning ----------

/**
 * Remove empty branches and trivially-true/false groups.
 *  - Empty children array → null
 *  - Single-child group → collapse to child
 *  - Remove conditions with null/undefined value (for non-nullary operators)
 */
export function pruneTree(node: FilterNode | null | undefined): FilterNode | null {
  if (!node) return null;

  if (node.type === "condition") {
    if (node.operator === "IS_NULL" || node.operator === "IS_NOT_NULL") {
      return node;
    }
    if (node.value === undefined || node.value === null || node.value === "") {
      return null;
    }
    return node;
  }

  // Group node
  const prunedChildren: FilterNode[] = [];
  for (const child of node.children) {
    const pruned = pruneTree(child);
    if (pruned) prunedChildren.push(pruned);
  }

  if (prunedChildren.length === 0) return null;
  if (prunedChildren.length === 1) return prunedChildren[0]!;

  return { type: "group", logic: node.logic, children: prunedChildren };
}

// ---------- Validation ----------

export interface TreeValidationError {
  path: string[];
  message: string;
}

/**
 * Validate a filter tree against a set of allowed field keys.
 * Returns an array of validation errors (empty = valid).
 */
export function validateTree(
  node: FilterNode | null | undefined,
  allowedFieldKeys: Set<string>,
  path: string[] = []
): TreeValidationError[] {
  if (!node) return [];

  if (node.type === "condition") {
    const errors: TreeValidationError[] = [];

    if (!allowedFieldKeys.has(node.fieldKey)) {
      errors.push({
        path: [...path, node.fieldKey],
        message: `Unknown field key: ${node.fieldKey}`,
      });
    }

    if (node.operator === "IS_NULL" || node.operator === "IS_NOT_NULL") {
      // No value required
    } else if (node.value === undefined || node.value === null) {
      errors.push({
        path: [...path, node.fieldKey],
        message: `Operator ${node.operator} requires a value`,
      });
    }

    if (node.operator === "BETWEEN") {
      if (node.value2 === undefined || node.value2 === null) {
        errors.push({
          path: [...path, node.fieldKey],
          message: "BETWEEN operator requires both value and value2",
        });
      }
    }

    return errors;
  }

  // Group
  const errors: TreeValidationError[] = [];
  if (node.children.length === 0) {
    errors.push({
      path,
      message: "Empty group",
    });
    return errors;
  }

  for (let i = 0; i < node.children.length; i++) {
    errors.push(...validateTree(node.children[i]!, allowedFieldKeys, [...path, String(i)]));
  }

  return errors;
}

// ---------- Authorization ----------

/**
 * Filter a tree to only include conditions whose fieldKeys are in the allowed set.
 * Groups with all children filtered out are removed.
 * Returns null if the entire tree is removed.
 */
export function authorizeTree(
  node: FilterNode | null | undefined,
  allowedFieldKeys: Set<string>
): FilterNode | null {
  if (!node) return null;

  if (node.type === "condition") {
    return allowedFieldKeys.has(node.fieldKey) ? node : null;
  }

  const authorizedChildren: FilterNode[] = [];
  for (const child of node.children) {
    const authorized = authorizeTree(child, allowedFieldKeys);
    if (authorized) authorizedChildren.push(authorized);
  }

  if (authorizedChildren.length === 0) return null;
  if (authorizedChildren.length === 1) return authorizedChildren[0]!;

  return { type: "group", logic: node.logic, children: authorizedChildren };
}
