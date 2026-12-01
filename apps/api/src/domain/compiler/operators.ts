/**
 * Operator Catalogue — single source of truth
 *
 * Every filter operator supported by DataZen is defined here.
 * Each operator carries:
 *  - code          Unique identifier matching REPORT_FILTER_OPERATORS.OPERATOR_CODE
 *  - label         Human-readable label for the UI
 *  - sqlTemplate   Function that returns a SQL fragment from a column expression and bind name
 *  - dataTypes     Set of DataType values this operator accepts
 *  - arity         "nullary" (IS_NULL / IS_NOT_NULL) | "unary" | "binary"
 */

import { DataType } from "@datazen/shared";

// ---------- Types ----------

export type Arity = "nullary" | "unary" | "binary";

export interface OperatorDef {
  code: string;
  label: string;
  sqlTemplate: (columnExpr: string, bindName: string) => string;
  dataTypes: DataType[];
  arity: Arity;
}

// ---------- Catalogue ----------

const ALL_TYPES: DataType[] = [DataType.TEXT, DataType.NUMBER, DataType.DATE, DataType.TIMESTAMP, DataType.BOOLEAN, DataType.ENUM, DataType.CLOB];
const COMPARABLE_TYPES: DataType[] = [DataType.NUMBER, DataType.DATE, DataType.TIMESTAMP];
const STRING_TYPES: DataType[] = [DataType.TEXT];

export const OPERATORS: Record<string, OperatorDef> = {
  EQ: {
    code: "EQ",
    label: "Equals",
    sqlTemplate: (col, bind) => `${col} = :${bind}`,
    dataTypes: ALL_TYPES,
    arity: "unary",
  },
  NE: {
    code: "NE",
    label: "Not equals",
    sqlTemplate: (col, bind) => `${col} <> :${bind}`,
    dataTypes: ALL_TYPES,
    arity: "unary",
  },
  LT: {
    code: "LT",
    label: "Less than",
    sqlTemplate: (col, bind) => `${col} < :${bind}`,
    dataTypes: COMPARABLE_TYPES,
    arity: "unary",
  },
  GT: {
    code: "GT",
    label: "Greater than",
    sqlTemplate: (col, bind) => `${col} > :${bind}`,
    dataTypes: COMPARABLE_TYPES,
    arity: "unary",
  },
  LE: {
    code: "LE",
    label: "Less than or equal",
    sqlTemplate: (col, bind) => `${col} <= :${bind}`,
    dataTypes: COMPARABLE_TYPES,
    arity: "unary",
  },
  GE: {
    code: "GE",
    label: "Greater than or equal",
    sqlTemplate: (col, bind) => `${col} >= :${bind}`,
    dataTypes: COMPARABLE_TYPES,
    arity: "unary",
  },
  LIKE: {
    code: "LIKE",
    label: "Contains",
    sqlTemplate: (col, bind) => `${col} LIKE :${bind} ESCAPE '\\'`,
    dataTypes: STRING_TYPES,
    arity: "unary",
  },
  NOT_LIKE: {
    code: "NOT_LIKE",
    label: "Does not contain",
    sqlTemplate: (col, bind) => `${col} NOT LIKE :${bind} ESCAPE '\\'`,
    dataTypes: STRING_TYPES,
    arity: "unary",
  },
  IN: {
    code: "IN",
    label: "Is one of",
    sqlTemplate: (col, bind) => `${col} IN (:${bind})`,
    dataTypes: ALL_TYPES,
    arity: "unary",
  },
  NOT_IN: {
    code: "NOT_IN",
    label: "Is not one of",
    sqlTemplate: (col, bind) => `${col} NOT IN (:${bind})`,
    dataTypes: ALL_TYPES,
    arity: "unary",
  },
  IS_NULL: {
    code: "IS_NULL",
    label: "Is empty",
    sqlTemplate: (col) => `${col} IS NULL`,
    dataTypes: ALL_TYPES,
    arity: "nullary",
  },
  IS_NOT_NULL: {
    code: "IS_NOT_NULL",
    label: "Is not empty",
    sqlTemplate: (col) => `${col} IS NOT NULL`,
    dataTypes: ALL_TYPES,
    arity: "nullary",
  },
  BETWEEN: {
    code: "BETWEEN",
    label: "Between",
    sqlTemplate: (col, bind) => `${col} BETWEEN :${bind}_lo AND :${bind}_hi`,
    dataTypes: COMPARABLE_TYPES,
    arity: "binary",
  },
  CONTAINS: {
    code: "CONTAINS",
    label: "Contains (Oracle)",
    sqlTemplate: (col, bind) => `CONTAINS(${col}, :${bind}) > 0`,
    dataTypes: STRING_TYPES,
    arity: "unary",
  },
  STARTS_WITH: {
    code: "STARTS_WITH",
    label: "Starts with",
    sqlTemplate: (col, bind) => `${col} LIKE :${bind} ESCAPE '\\'`,
    dataTypes: STRING_TYPES,
    arity: "unary",
  },
  ENDS_WITH: {
    code: "ENDS_WITH",
    label: "Ends with",
    sqlTemplate: (col, bind) => `${col} LIKE :${bind} ESCAPE '\\'`,
    dataTypes: STRING_TYPES,
    arity: "unary",
  },
};

// ---------- Helpers ----------

export function getOperator(code: string): OperatorDef | undefined {
  return OPERATORS[code];
}

export function isSupportedOperator(code: string, dataType: DataType): boolean {
  const op = OPERATORS[code];
  if (!op) return false;
  return op.dataTypes.includes(dataType);
}

export function getDefaultOperators(dataType: DataType): string[] {
  return Object.values(OPERATORS)
    .filter((op) => op.dataTypes.includes(dataType))
    .map((op) => op.code);
}

export function allOperatorCodes(): string[] {
  return Object.keys(OPERATORS);
}
