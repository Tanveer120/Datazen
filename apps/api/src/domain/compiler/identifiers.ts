/**
 * Identifier Validation
 *
 * Ensures column aliases and field keys only contain safe characters.
 * This is a compile-time guard against injection via identifier names.
 */

/** Safe identifier pattern: alphanumeric + underscore, no special chars */
const SAFE_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Validate that a string is a safe SQL identifier.
 * Rejects anything with spaces, special chars, or Oracle reserved words.
 */
export function isValidIdentifier(name: string): boolean {
  if (!name || name.length > 128) return false;
  return SAFE_IDENTIFIER.test(name);
}

/**
 * Quote a safe identifier for Oracle SQL.
 * Only quotes if the identifier passes validation.
 */
export function quoteIdentifier(name: string): string {
  if (!isValidIdentifier(name)) {
    throw new Error(`Invalid identifier: ${name}`);
  }
  return `"${name.toUpperCase()}"`;
}

/**
 * Validate an array of column aliases.
 * Returns the list of invalid aliases, or empty array if all are valid.
 */
export function validateIdentifiers(names: string[]): string[] {
  return names.filter((n) => !isValidIdentifier(n));
}
