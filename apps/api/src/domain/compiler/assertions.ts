/**
 * Safety Assertions
 *
 * Compile-time and runtime safety checks for the compiler pipeline.
 * Ensures no user-provided values leak into SQL text.
 */

import type { FilterNode } from "./filterTree.js";
import type { FilterFieldMeta } from "./filters.js";

/**
 * Assert that a SQL string contains no literal values that look like user input.
 * This is a defense-in-depth check — the real safety comes from bind parameters.
 */
export function assertNoLiterals(sql: string): void {
  // Check for common injection patterns
  const dangerousPatterns = [
    /^\s*(DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|GRANT|REVOKE)\b/im,
    /;\s*(DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|GRANT|REVOKE)\b/i,
    /\bUNION\s+(ALL\s+)?SELECT\b/i,
    /--\s/,
    /\/\*.*\*\//,
    /\bxp_cmdshell\b/i,
    /\bUTL_HTTP\b/i,
  ];

  for (const pattern of dangerousPatterns) {
    if (pattern.test(sql)) {
      throw new Error(`Safety assertion failed: suspicious pattern detected in SQL: ${pattern.source}`);
    }
  }
}

/**
 * Assert that all field keys in a filter tree exist in the metadata.
 */
export function assertFieldKeysExist(
  tree: FilterNode | null | undefined,
  filterFields: FilterFieldMeta[]
): void {
  if (!tree) return;

  const allowedKeys = new Set(filterFields.map((f) => f.fieldKey));

  function check(node: FilterNode): void {
    if (node.type === "condition") {
      if (!allowedKeys.has(node.fieldKey)) {
        throw new Error(`Field key '${node.fieldKey}' is not defined in report metadata`);
      }
    } else {
      for (const child of node.children) {
        check(child);
      }
    }
  }

  check(tree);
}
