/**
 * Trusted Expression Validator
 *
 * Validates filter expressions that appear in PLACEHOLDER mode.
 * These expressions are written by the admin and injected into the SQL
 * via the placeholder substitution.
 *
 * Security rules:
 *  - Only allow safe SQL fragments (column refs, operators, binds)
 *  - Reject DML, DDL, PL/SQL, and system calls
 *  - Reject string literals that could break out of context
 *  - Reject semicolons (multi-statement injection)
 *  - Reject comment syntax (obfuscation)
 */

import { stripComments } from "./validator.js";

export interface ExpressionValidationResult {
  valid: boolean;
  errors: string[];
}

// Keywords/clauses that must not appear in a filter expression
const BLOCKED_KEYWORDS = [
  // DML
  /\bINSERT\b/i,
  /\bUPDATE\b/i,
  /\bDELETE\b/i,
  /\bMERGE\b/i,
  /\bSELECT\b/i, // No subqueries in filter expressions
  /\bFROM\b/i,
  /\bINTO\b/i,
  // DDL
  /\bCREATE\b/i,
  /\bDROP\b/i,
  /\bALTER\b/i,
  /\bTRUNCATE\b/i,
  // PL/SQL
  /\bDECLARE\b/i,
  /\bBEGIN\b/i,
  /\bEND\b/i,
  /\bEXECUTE\b/i,
  /\bEXEC\b/i,
  /\bCALL\b/i,
  // System
  /\bUTL_\w+/i,
  /\bDBMS_\w+/i,
  /\bSYS\.\w+/i,
  /\bV\$/i,
  /\bDUAL\b/i,
  // Oracle session
  /\bALTER\s+SESSION\b/i,
  /\bCOMMIT\b/i,
  /\bROLLBACK\b/i,
  /\bSAVEPOINT\b/i,
];

// Characters/patterns that are always suspicious
const SUSPICIOUS_PATTERNS = [
  { pattern: /;/, message: "Semicolons are not allowed in filter expressions" },
  { pattern: /--/, message: "Line comments are not allowed in filter expressions" },
  { pattern: /\/\*/, message: "Block comments are not allowed in filter expressions" },
  { pattern: /\*\//, message: "Block comment end is not allowed in filter expressions" },
];

/**
 * Validate a filter expression used in PLACEHOLDER mode.
 *
 * The expression is a fragment like:
 *   "T0"."STATUS" = :P_STATUS
 *   "T0"."CREATED_AT" >= SYSDATE - :P_DAYS
 */
export function validateTrustedExpression(expression: string): ExpressionValidationResult {
  const errors: string[] = [];

  if (!expression || !expression.trim()) {
    return { valid: false, errors: ["Expression cannot be empty"] };
  }

  // Strip comments first
  const cleaned = stripComments(expression).trim();

  // Check for blocked keywords
  for (const kw of BLOCKED_KEYWORDS) {
    if (kw.test(cleaned)) {
      const match = cleaned.match(kw);
      errors.push(`Keyword "${match?.[0]}" is not allowed in filter expressions`);
    }
  }

  // Check suspicious patterns
  for (const { pattern, message } of SUSPICIOUS_PATTERNS) {
    if (pattern.test(cleaned)) {
      errors.push(message);
    }
  }

  // Check for unmatched quotes
  let quoteCount = 0;
  let inString = false;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === "'" && !inString) {
      inString = true;
      quoteCount++;
    } else if (cleaned[i] === "'" && inString) {
      if (i + 1 < cleaned.length && cleaned[i + 1] === "'") {
        i++;
        continue;
      }
      inString = false;
    }
  }
  if (inString) {
    errors.push("Unmatched string literal in expression");
  }

  let quotedIdCount = 0;
  let inQuotedId = false;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '"' && !inQuotedId) {
      inQuotedId = true;
      quotedIdCount++;
    } else if (cleaned[i] === '"' && inQuotedId) {
      inQuotedId = false;
    }
  }

  // Check for dx_ prefixed binds (reserved)
  if (/:\s*dx_\w+/i.test(cleaned)) {
    errors.push('Bind parameters starting with "dx_" are reserved for DataZen');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
