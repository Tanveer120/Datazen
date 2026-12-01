/**
 * Sort Compiler
 *
 * Compiles sort specifications into SQL ORDER BY fragments.
 * Column aliases come from metadata — never user input.
 */

import { quoteIdentifier, isValidIdentifier } from "./identifiers.js";

export interface SortSpec {
  alias: string;
  direction: "ASC" | "DESC";
}

/**
 * Compile sort specs into an ORDER BY clause fragment.
 * @param sorts Array of sort specifications
 * @param allowedAliases Set of valid column aliases from metadata
 * @returns SQL ORDER BY fragment (without the ORDER BY keyword), or null if empty
 */
export function compileSort(
  sorts: SortSpec[] | undefined,
  allowedAliases: Set<string>
): string | null {
  if (!sorts || sorts.length === 0) return null;

  const parts: string[] = [];
  for (const sort of sorts) {
    if (!isValidIdentifier(sort.alias)) continue;
    if (!allowedAliases.has(sort.alias)) continue;
    const dir = sort.direction === "DESC" ? "DESC" : "ASC";
    parts.push(`${quoteIdentifier(sort.alias)} ${dir}`);
  }

  return parts.length > 0 ? parts.join(", ") : null;
}
