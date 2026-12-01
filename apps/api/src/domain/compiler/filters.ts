/**
 * Filter Compiler
 *
 * Compiles a FilterTree into a SQL WHERE fragment + bind parameters.
 * Security model:
 *  - Column expressions come from metadata (REPORT_FILTER_FIELDS.EXPRESSION)
 *  - Values go through BindMap → oracledb bind parameters
 *  - Never interpolate user values into SQL text
 */

import type { FilterNode, FilterCondition, FilterGroup } from "./filterTree.js";
import { getOperator } from "./operators.js";
import { BindMap } from "./binds.js";
import { buildLargeInputFragment, type LargeInputMode } from "./largeInput.js";

// ---------- Filter metadata ----------

export interface FilterFieldMeta {
  fieldKey: string;
  expression: string;
  dataxDataType: InputDataType;
  isCaseInsensitive: boolean;
  isLargeInputEnabled?: boolean;
}

export type InputDataType = "TEXT" | "NUMBER" | "DATE" | "CLOB";

// ---------- Coercion ----------

function coerceValue(raw: unknown, dataType: string): unknown {
  if (raw === null || raw === undefined) return null;

  switch (dataType) {
    case "NUMBER":
      if (typeof raw === "string") {
        const n = Number(raw);
        if (Number.isNaN(n)) return null;
        return n;
      }
      return typeof raw === "number" ? raw : null;
    case "DATE":
    case "TIMESTAMP":
      if (typeof raw === "string") return raw;
      if (raw instanceof Date) return raw.toISOString();
      return String(raw);
    default:
      return String(raw);
  }
}

// ---------- Compiler ----------

function compileCondition(
  condition: FilterCondition,
  fieldMap: Map<string, FilterFieldMeta>,
  binds: BindMap
): string | null {
  const field = fieldMap.get(condition.fieldKey);
  if (!field) return null;

  const op = getOperator(condition.operator);
  if (!op) return null;

  // For case-insensitive text fields, wrap expression in UPPER()
  const columnExpr = field.isCaseInsensitive
    ? `UPPER(${field.expression})`
    : field.expression;

  // Nullary operators (IS_NULL, IS_NOT_NULL) don't need a value
  if (op.arity === "nullary") {
    return op.sqlTemplate(columnExpr, "");
  }

  // IN / NOT_IN: handle array values before coercion
  if (condition.operator === "IN" || condition.operator === "NOT_IN") {
    if (!Array.isArray(condition.value) || condition.value.length === 0) return null;

    // Large input marker: value is ["__LARGE_INPUT__"] — use GTT semi-join
    if (condition.value.length === 1 && condition.value[0] === "__LARGE_INPUT__") {
      const mode: LargeInputMode = condition.operator === "IN" ? "INCLUDE" : "EXCLUDE";
      return buildLargeInputFragment(
        {
          columnExpr,
          dataType: field.dataxDataType as "TEXT" | "NUMBER" | "DATE",
          mode,
        },
        binds
      );
    }

    const coerced = condition.value.map((v) => coerceValue(v, field.dataxDataType));
    const bindName = binds.addList(condition.fieldKey, coerced);
    return op.sqlTemplate(columnExpr, bindName);
  }

  // BETWEEN uses two binds keyed off one base name
  if (condition.operator === "BETWEEN") {
    const lo = coerceValue(condition.value, field.dataxDataType);
    const hi = coerceValue(condition.value2, field.dataxDataType);
    if (lo === null || hi === null) return null;
    const base = binds.addBetween(condition.fieldKey, lo, hi);
    return op.sqlTemplate(columnExpr, base);
  }

  // STARTS_WITH / ENDS_WITH / LIKE / NOT_LIKE need LIKE wildcard wrapping; escape user wildcards first
  let value = coerceValue(condition.value, field.dataxDataType);
  const isLikeOp =
    condition.operator === "STARTS_WITH" ||
    condition.operator === "ENDS_WITH" ||
    condition.operator === "LIKE" ||
    condition.operator === "NOT_LIKE";

  if (isLikeOp && value !== null && typeof value === "string") {
    value = value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  }
  if (value !== null && field.isCaseInsensitive && typeof value === "string") {
    value = value.toUpperCase();
  }

  if (condition.operator === "STARTS_WITH" && typeof value === "string") {
    value = `${value}%`;
  } else if (condition.operator === "ENDS_WITH" && typeof value === "string") {
    value = `%${value}`;
  } else if (condition.operator === "LIKE" && typeof value === "string") {
    value = `%${value}%`;
  } else if (condition.operator === "NOT_LIKE" && typeof value === "string") {
    value = `%${value}%`;
  }

  // Unary operators
  if (value === null || value === undefined) return null;
  const bindName = binds.add(condition.fieldKey, value);
  return op.sqlTemplate(columnExpr, bindName);
}

function compileGroup(
  group: FilterGroup,
  fieldMap: Map<string, FilterFieldMeta>,
  binds: BindMap
): string | null {
  const parts: string[] = [];

  for (const child of group.children) {
    const compiled = compileNode(child, fieldMap, binds);
    if (compiled) parts.push(compiled);
  }

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0]!;
  return `(${parts.join(` ${group.logic} `)})`;
}

function compileNode(
  node: FilterNode,
  fieldMap: Map<string, FilterFieldMeta>,
  binds: BindMap
): string | null {
  if (node.type === "condition") {
    return compileCondition(node, fieldMap, binds);
  }
  return compileGroup(node, fieldMap, binds);
}

/**
 * Compile a filter tree into a SQL WHERE fragment (without the WHERE keyword).
 * Returns null if the tree is empty after compilation.
 */
export function compileFilters(
  tree: FilterNode | null | undefined,
  filterFields: FilterFieldMeta[],
  binds: BindMap
): string | null {
  if (!tree) return null;

  const fieldMap = new Map(filterFields.map((f) => [f.fieldKey, f]));
  return compileNode(tree, fieldMap, binds);
}
