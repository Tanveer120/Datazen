/**
 * SQL Save-Time Validator
 *
 * Validates raw SQL pasted by an administrator before it enters the DataX system.
 * Rules:
 *  1. Strip SQL comments (-- line and block comments)
 *  2. Reject trailing semicolons (single statement only)
 *  3. Require the statement to begin with SELECT or WITH
 *  4. Reject FOR UPDATE / FOR SHARE / LOCK IN SHARE MODE
 *  5. Detect top-level ORDER BY -> warning (redundant with outer pagination)
 *  6. Extract bind parameter names (:name), reject dx_ prefixed binds
 */

import { hasPlaceholder } from "./placeholder.js";

// ---------- Types ----------

export type Severity = "error" | "warning";

export interface ValidationMessage {
  severity: Severity;
  code: string;
  message: string;
  /** Offset into the *cleaned* SQL text where applicable */
  offset?: number;
}

export interface ValidationResult {
  valid: boolean;
  messages: ValidationMessage[];
  /** Cleaned SQL with comments stripped */
  cleaned: string;
  /** Detected bind parameter names (without the colon) */
  bindNames: string[];
  /** Whether the placeholder token is present */
  hasPlaceholderToken: boolean;
  /** Detected filter mode */
  filterMode: "WRAP" | "PLACEHOLDER";
  /** Top-level ORDER BY present (warning) */
  hasOrderBy: boolean;
}

// ---------- Comment stripping ----------

/**
 * Strip SQL comments from source text.
 * Handles:
 *  - Single-line comments (-- ... \n)
 *  - Block comments (/* ... * /)
 * Does NOT strip comments inside string literals (Oracle uses '' escaping).
 */
export function stripComments(sql: string): string {
  let result = "";
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    // String literal — pass through untouched
    if (ch === "'") {
      result += ch;
      i++;
      while (i < sql.length) {
        const c = sql[i];
        result += c;
        i++;
        if (c === "'" && i < sql.length && sql[i] === "'") {
          // Escaped quote — skip both
          result += sql[i];
          i++;
        } else if (c === "'") {
          break; // End of string
        }
      }
      continue;
    }
    // Single-line comment
    if (ch === "-" && i + 1 < sql.length && sql[i + 1] === "-") {
      i += 2;
      while (i < sql.length && sql[i] !== "\n") i++;
      // Add a space instead of the comment
      result += " ";
      continue;
    }
    // Block comment
    if (ch === "/" && i + 1 < sql.length && sql[i + 1] === "*") {
      i += 2;
      let depth = 1;
      while (i < sql.length && depth > 0) {
        if (sql[i] === "/" && i + 1 < sql.length && sql[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (sql[i] === "*" && i + 1 < sql.length && sql[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      result += " ";
      continue;
    }
    result += ch;
    i++;
  }
  return result;
}

// ---------- Token helpers ----------

function normalizeWhitespace(sql: string): string {
  return sql.replace(/[\t\r]+/g, " ");
}

function leadingKeyword(sql: string): string | null {
  const m = sql.match(/^\s*(\S+)/);
  return m && m[1] ? m[1].toUpperCase() : null;
}

/**
 * Check whether the given SQL statement is a SELECT-type statement
 * (SELECT or WITH ... SELECT).
 */
function isSelectStatement(sql: string): boolean {
  const kw = leadingKeyword(sql);
  return kw === "SELECT" || kw === "WITH";
}

// ---------- FOR UPDATE detection ----------

/**
 * Detect FOR UPDATE / FOR SHARE / LOCK IN SHARE MODE.
 * These are terminal clauses and always appear after the main query body.
 * We do a simple scan outside of string literals.
 */
function detectForUpdate(sql: string): boolean {
  // Simple pattern: look for FOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE)
  // Also catch LOCK IN SHARE MODE
  const patterns = [
    /\bFOR\s+UPDATE\b/i,
    /\bFOR\s+SHARE\b/i,
    /\bFOR\s+NO\s+KEY\s+UPDATE\b/i,
    /\bLOCK\s+IN\s+SHARE\s+MODE\b/i,
  ];
  return patterns.some((p) => p.test(sql));
}

// ---------- ORDER BY detection ----------

/**
 * Detect DML keywords at top level (paren depth 0).
 * Catches CTE+DML like: WITH cte AS (...) INSERT INTO ...
 */
function detectTopLevelDml(sql: string): boolean {
  let depth = 0;
  let inString = false;
  let inQuotedId = false;
  const dmlPattern = /^\s*(INSERT|UPDATE|DELETE|MERGE)\b/i;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]!;

    if (ch === "'" && !inQuotedId) {
      inString = !inString;
      continue;
    }
    if (ch === '"' && !inString) {
      inQuotedId = !inQuotedId;
      continue;
    }
    if (inString || inQuotedId) continue;

    if (ch === "(") { depth++; continue; }
    if (ch === ")") { depth = Math.max(0, depth - 1); continue; }

    if (depth === 0) {
      const rest = sql.slice(i);
      if (dmlPattern.test(rest)) return true;
    }
  }
  return false;
}

/**
 * Detect top-level ORDER BY using paren-depth scan.
 * Returns true if ORDER BY appears at paren depth 0 (top-level).
 * ORDER BY inside subqueries, CTEs, or functions is ignored.
 */
function detectTopLevelOrderBy(sql: string): boolean {
  let depth = 0;
  let inString = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];

    // String literal
    if (ch === "'" && !inString) {
      inString = true;
      i++;
      continue;
    }
    if (ch === "'" && inString) {
      if (i + 1 < sql.length && sql[i + 1] === "'") {
        i += 2;
        continue;
      }
      inString = false;
      i++;
      continue;
    }
    if (inString) {
      i++;
      continue;
    }

    if (ch === "(") {
      depth++;
      i++;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      i++;
      continue;
    }

    // Check for ORDER BY at depth 0
    if (depth === 0) {
      const rest = sql.slice(i);
      if (/^\s+ORDER\s+BY\b/i.test(rest)) {
        return true;
      }
    }

    i++;
  }

  return false;
}

// ---------- Bind extraction ----------

/**
 * Extract named bind parameters from SQL.
 * Oracle bind syntax: :name where name starts with a letter or _ and
 * contains letters, digits, and underscores.
 *
 * Skips:
 *  - Quoted identifiers ("name")
 *  - String literals ('...')
 *  - Double-colon type casts (::type — not Oracle, but defensive)
 */
function extractBinds(sql: string): { names: string[]; hasDxPrefix: boolean } {
  const names: string[] = [];
  const seen = new Set<string>();
  let inString = false;
  let inQuotedId = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];

    // String literal
    if (ch === "'" && !inQuotedId) {
      inString = !inString;
      i++;
      continue;
    }
    // Quoted identifier
    if (ch === '"' && !inString) {
      inQuotedId = !inQuotedId;
      i++;
      continue;
    }

    if (inString || inQuotedId) {
      i++;
      continue;
    }

    // Bind parameter
    if (ch === ":" && i + 1 < sql.length && sql[i + 1] !== ":") {
      const rest = sql.slice(i + 1);
      const m = rest.match(/^([A-Za-z_]\w*)/);
      if (m && m[1]) {
        const name = m[1];
        if (!seen.has(name)) {
          seen.add(name);
          names.push(name);
        }
        i += 1 + m[0].length;
        continue;
      }
    }

    i++;
  }

  const hasDxPrefix = names.some((n) => n.toLowerCase().startsWith("dx_"));
  return { names, hasDxPrefix };
}

// ---------- Main validator ----------

export interface ValidateOptions {
  /** Allow placeholder token (default: true) */
  allowPlaceholder?: boolean;
}

const DEFAULT_OPTIONS: ValidateOptions = {
  allowPlaceholder: true,
};

export function validateSql(sql: string, opts?: ValidateOptions): ValidationResult {
  const options = { ...DEFAULT_OPTIONS, ...opts };
  const messages: ValidationMessage[] = [];

  if (!sql || !sql.trim()) {
    return {
      valid: false,
      messages: [{ severity: "error", code: "EMPTY_SQL", message: "SQL cannot be empty" }],
      cleaned: "",
      bindNames: [],
      hasPlaceholderToken: false,
      filterMode: "WRAP",
      hasOrderBy: false,
    };
  }

  // Step 0: Check for placeholder token BEFORE stripping comments
  // (since /* DATAX_FILTERS */ is technically a block comment)
  const hasPlaceholderToken = hasPlaceholder(sql);
  let filterMode: "WRAP" | "PLACEHOLDER" = "WRAP";

  if (hasPlaceholderToken) {
    filterMode = "PLACEHOLDER";
    if (!options.allowPlaceholder) {
      messages.push({
        severity: "error",
        code: "PLACEHOLDER_NOT_ALLOWED",
        message: "/* DATAX_FILTERS */ token is not allowed in this context",
      });
    }
  }

  // Step 1: Strip comments
  const cleaned = normalizeWhitespace(stripComments(sql)).trim();

  // Step 2: Reject trailing semicolons
  if (/;\s*$/.test(cleaned)) {
    messages.push({
      severity: "error",
      code: "TRAILING_SEMICOLON",
      message: "Remove the trailing semicolon — DataZen executes a single statement",
    });
  }

  // Step 3: Require SELECT or WITH
  if (!isSelectStatement(cleaned)) {
    messages.push({
      severity: "error",
      code: "NOT_SELECT",
      message: "Only SELECT or WITH...SELECT statements are allowed",
    });
  }

  // Step 3b: Detect CTE+DML (WITH ... INSERT/UPDATE/DELETE)
  if (isSelectStatement(cleaned) && detectTopLevelDml(cleaned)) {
    messages.push({
      severity: "error",
      code: "NOT_SELECT",
      message: "CTE statements with DML (INSERT/UPDATE/DELETE) are not allowed",
    });
  }

  // Step 4: Reject FOR UPDATE
  if (detectForUpdate(cleaned)) {
    messages.push({
      severity: "error",
      code: "FOR_UPDATE",
      message: "FOR UPDATE / FOR SHARE clauses are not allowed",
    });
  }

  // Step 5: Top-level ORDER BY → warning
  const hasOrderBy = detectTopLevelOrderBy(cleaned);
  if (hasOrderBy) {
    messages.push({
      severity: "warning",
      code: "TOP_LEVEL_ORDER_BY",
      message:
        "Top-level ORDER BY is redundant — DataZen applies its own ordering. Consider removing it.",
    });
  }

  // Step 6: Extract binds
  const { names: bindNames, hasDxPrefix } = extractBinds(cleaned);
  if (hasDxPrefix) {
    messages.push({
      severity: "error",
      code: "RESERVED_BIND_PREFIX",
      message:
        'Bind parameters starting with "dx_" are reserved for DataZen internal use',
    });
  }

  // Step 8: Multi-statement detection (simple: semicolons inside non-string context)
  const afterFirstStmt = detectMultiStatement(cleaned);
  if (afterFirstStmt) {
    messages.push({
      severity: "error",
      code: "MULTI_STATEMENT",
      message: "Multiple statements are not allowed — only one SELECT per report",
    });
  }

  const valid = messages.filter((m) => m.severity === "error").length === 0;

  return {
    valid,
    messages,
    cleaned,
    bindNames,
    hasPlaceholderToken,
    filterMode,
    hasOrderBy,
  };
}

// ---------- Multi-statement detection ----------

/**
 * Detect if the SQL contains more than one statement.
 * Looks for semicolons that are not inside string literals or quoted identifiers.
 */
function detectMultiStatement(sql: string): boolean {
  let inString = false;
  let inQuotedId = false;
  let foundSemicolon = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i]!;

    if (ch === "'" && !inQuotedId) {
      inString = !inString;
      continue;
    }
    if (ch === '"' && !inString) {
      inQuotedId = !inQuotedId;
      continue;
    }
    if (inString || inQuotedId) {
      continue;
    }
    if (ch === ";") {
      if (foundSemicolon) return true;
      foundSemicolon = true;
      continue;
    }
    if (foundSemicolon && /\S/.test(ch)) {
      return true;
    }
  }

  return false;
}
