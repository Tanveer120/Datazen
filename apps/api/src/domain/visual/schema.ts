/**
 * Visual Definition Schema
 *
 * Zod schema for the visual report definition stored in REPORT_VERSIONS.VISUAL_DEFINITION_JSON.
 * The visual definition describes a report built from data sources (tables/views)
 * with joins, selected columns, filter fields, and parameters.
 *
 * On publish, this definition is compiled into a SQL query (SQL_TEXT).
 */

import { z } from "zod";

// ---------- Source alias (a table/view in the query) ----------

export const SourceAliasSchema = z.object({
  /** Unique alias for this source in the query (e.g., "e", "d") */
  alias: z.string().min(1).max(30).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be a valid identifier"),
  /** Data source ID from DATA_SOURCES table */
  sourceId: z.number().int().positive(),
  /** Oracle owner (schema) — e.g., "HR", "SCOTT" */
  oracleOwner: z.string().min(1).max(128),
  /** Oracle object name — e.g., "EMPLOYEES", "DEPARTMENTS" */
  oracleName: z.string().min(1).max(128),
  /** Optional: override the default table alias label */
  label: z.string().max(100).optional(),
});

export type SourceAlias = z.infer<typeof SourceAliasSchema>;

// ---------- Join specification ----------

export const JoinTypeSchema = z.enum(["INNER", "LEFT", "RIGHT", "FULL", "EQUAL"]);
export type JoinType = z.infer<typeof JoinTypeSchema>;

const QUALIFIED_COL_REGEX = /^[A-Za-z_][A-Za-z0-9_]*\.[A-Za-z_][A-Za-z0-9_]*$/;

export const JoinConditionSchema = z.object({
  /** Left side: "alias.column" */
  left: z.string().min(1).max(260).regex(QUALIFIED_COL_REGEX, "Must be a valid alias.column identifier"),
  /** Right side: "alias.column" */
  right: z.string().min(1).max(260).regex(QUALIFIED_COL_REGEX, "Must be a valid alias.column identifier"),
});

export const JoinSchema = z.object({
  /** Type of join */
  type: JoinTypeSchema,
  /** Source alias being joined */
  sourceAlias: z.string().min(1).max(30),
  /** Join conditions */
  on: z.array(JoinConditionSchema).min(1, "At least one join condition required"),
});

export type Join = z.infer<typeof JoinSchema>;

// ---------- Column selection ----------

export const ColumnSelectionSchema = z.object({
  /** Source alias reference */
  sourceAlias: z.string().min(1).max(30),
  /** Column name in the source table/view */
  columnName: z.string().min(1).max(128),
  /** Result alias in the output */
  resultAlias: z.string().min(1).max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be a valid identifier"),
  /** Display label for the user */
  displayLabel: z.string().min(1).max(200),
  /** DataX data type */
  dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
  /** Is this column selectable by the user? */
  isSelectable: z.boolean().default(true),
  /** Is this column in the default output? */
  isDefaultOutput: z.boolean().default(true),
  /** Is this column sortable? */
  isSortable: z.boolean().default(true),
  /** Is this column sensitive (restricted)? */
  isSensitive: z.boolean().default(false),
  /** Display order (1-based) */
  displayOrder: z.number().int().positive(),
  /** Optional format mask (e.g., "999,999.00" for numbers) */
  formatMask: z.string().max(100).optional(),
});

export type ColumnSelection = z.infer<typeof ColumnSelectionSchema>;

// ---------- Filter field ----------

export const FilterFieldSchema = z.object({
  /** Source alias reference */
  sourceAlias: z.string().min(1).max(30),
  /** Column name in the source */
  columnName: z.string().min(1).max(128),
  /** Unique field key for this filter */
  fieldKey: z.string().min(1).max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be a valid identifier"),
  /** Display label */
  displayLabel: z.string().min(1).max(200),
  /** DataX data type */
  dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
  /** Is comparison case-insensitive? */
  isCaseInsensitive: z.boolean().default(true),
  /** Allowed operators */
  operators: z.array(z.string().min(1).max(30)).min(1, "At least one operator required"),
  /** Display order */
  displayOrder: z.number().int().positive(),
});

export type FilterField = z.infer<typeof FilterFieldSchema>;

// ---------- Parameter ----------

export const ParameterSchema = z.object({
  /** Parameter name (with or without P_ prefix) */
  paramName: z.string().min(1).max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "Must be a valid identifier"),
  /** Display label */
  displayLabel: z.string().min(1).max(200),
  /** DataX data type */
  dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
  /** Is this parameter required? */
  isRequired: z.boolean().default(true),
  /** Default value (as string) */
  defaultValue: z.string().max(500).optional(),
  /** UI control type */
  uiControl: z.enum(["TEXT", "NUMBER", "DATE", "SELECT"]).default("TEXT"),
  /** Is this parameter sensitive? */
  isSensitive: z.boolean().default(false),
  /** Is this parameter multi-value? */
  isMultiValue: z.boolean().default(false),
  /** Display order */
  displayOrder: z.number().int().positive(),
});

export type Parameter = z.infer<typeof ParameterSchema>;

// ---------- Full visual definition ----------

export const VisualDefinitionSchema = z.object({
  /** Data source aliases used in this report */
  sources: z.array(SourceAliasSchema).min(1, "At least one data source required"),
  /** Join specifications (empty array = single source, no joins) */
  joins: z.array(JoinSchema).default([]),
  /** Column selections */
  columns: z.array(ColumnSelectionSchema).min(1, "At least one column required"),
  /** Filter fields */
  filterFields: z.array(FilterFieldSchema).default([]),
  /** Report parameters */
  parameters: z.array(ParameterSchema).default([]),
  /** Default sort order */
  defaultSort: z.array(z.object({
    resultAlias: z.string(),
    direction: z.enum(["ASC", "DESC"]),
  })).default([]),
});

export type VisualDefinition = z.infer<typeof VisualDefinitionSchema>;

// ---------- Validation helpers ----------

export interface ValidationError {
  path: string;
  message: string;
}

/**
 * Validate a visual definition and return structured errors.
 */
export function validateVisualDef(data: unknown): {
  valid: boolean;
  definition: VisualDefinition | null;
  errors: ValidationError[];
} {
  const result = VisualDefinitionSchema.safeParse(data);
  if (result.success) {
    return { valid: true, definition: result.data, errors: [] };
  }
  return {
    valid: false,
    definition: null,
    errors: result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  };
}

/**
 * Cross-validate a visual definition for consistency:
 * - All sourceAlias references in columns, joins, filters point to declared sources
 * - Join conditions reference valid alias.column pairs
 * - No duplicate aliases or result aliases
 */
export function crossValidate(def: VisualDefinition): ValidationError[] {
  const errors: ValidationError[] = [];
  const sourceAliases = new Set(def.sources.map((s) => s.alias));
  const resultAliases = new Set<string>();

  // Check column sourceAlias references
  for (const col of def.columns) {
    if (!sourceAliases.has(col.sourceAlias)) {
      errors.push({
        path: `columns[${col.resultAlias}].sourceAlias`,
        message: `Unknown source alias "${col.sourceAlias}"`,
      });
    }
    if (resultAliases.has(col.resultAlias)) {
      errors.push({
        path: `columns[${col.resultAlias}].resultAlias`,
        message: `Duplicate result alias "${col.resultAlias}"`,
      });
    }
    resultAliases.add(col.resultAlias);
  }

  // Check join sourceAlias references
  for (const [i, join] of def.joins.entries()) {
    if (!sourceAliases.has(join.sourceAlias)) {
      errors.push({
        path: `joins[${i}].sourceAlias`,
        message: `Unknown source alias "${join.sourceAlias}"`,
      });
    }
    // Validate join condition references
    for (const cond of join.on) {
      const leftAlias = cond.left.split(".")[0];
      const rightAlias = cond.right.split(".")[0];
      if (leftAlias && !sourceAliases.has(leftAlias)) {
        errors.push({
          path: `joins[${i}].on.left`,
          message: `Unknown source alias "${leftAlias}" in join condition`,
        });
      }
      if (rightAlias && !sourceAliases.has(rightAlias)) {
        errors.push({
          path: `joins[${i}].on.right`,
          message: `Unknown source alias "${rightAlias}" in join condition`,
        });
      }
    }
  }

  // Check filter field sourceAlias references
  for (const filter of def.filterFields) {
    if (!sourceAliases.has(filter.sourceAlias)) {
      errors.push({
        path: `filterFields[${filter.fieldKey}].sourceAlias`,
        message: `Unknown source alias "${filter.sourceAlias}"`,
      });
    }
  }

  return errors;
}
