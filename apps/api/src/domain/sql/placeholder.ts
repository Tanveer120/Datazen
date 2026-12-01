/**
 * Placeholder Token Utilities
 *
 * The placeholder token is the mechanism that lets
 * administrators tell DataZen where to inject user-defined filter conditions.
 *
 * Rules:
 *  - Must appear at most once
 *  - Must NOT appear inside a string literal
 *  - In WRAP mode the token is absent and DataZen wraps the entire query
 *  - In PLACEHOLDER mode the token is required at save time
 */

export const PLACEHOLDER_TOKEN = "/* DATAZEN_FILTERS */";
export const LEGACY_PLACEHOLDER_TOKEN = "/* DATAX_FILTERS */";

const TOKENS = [PLACEHOLDER_TOKEN, LEGACY_PLACEHOLDER_TOKEN];

/**
 * Check whether the SQL text contains the placeholder token.
 * Does NOT match inside string literals.
 */
export function hasPlaceholder(sql: string): boolean {
  return extractPlaceholder(sql) !== null;
}

/**
 * Find the position of the placeholder token in the SQL text.
 * Returns the start offset or null if not found.
 * Does not match inside string literals.
 */
export function extractPlaceholder(sql: string): { offset: number; end: number } | null {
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

    // Check for tokens
    for (const token of TOKENS) {
      if (sql.substring(i, i + token.length) === token) {
        return { offset: i, end: i + token.length };
      }
    }

    i++;
  }

  return null;
}

/**
 * Replace the placeholder token with the given SQL fragment.
 * Returns the modified SQL, or the original if no token is found.
 */
export function replacePlaceholder(sql: string, replacement: string): string {
  const pos = extractPlaceholder(sql);
  if (!pos) return sql;
  return sql.substring(0, pos.offset) + replacement + sql.substring(pos.end);
}

/**
 * Validate that the placeholder token appears at most once.
 * Returns an error message if violated.
 */
export function validatePlaceholderCount(sql: string): string | null {
  let count = 0;
  let inString = false;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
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

    let matched = false;
    for (const token of TOKENS) {
      if (sql.substring(i, i + token.length) === token) {
        count++;
        i += token.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    i++;
  }

  if (count > 1) {
    return `/* DATAZEN_FILTERS */ appears ${count} times — it must appear at most once`;
  }
  return null;
}
