/**
 * Projection Builder
 *
 * Builds the SELECT column list from metadata.
 * Column aliases come from REPORT_COLUMNS.RESULT_ALIAS — admin-configured, stored in DB.
 * These are validated against the identifier pattern and quoted for Oracle.
 */

import { quoteIdentifier, isValidIdentifier } from "./identifiers.js";

export interface ColumnMeta {
  resultAlias: string;
  isSelectable: boolean;
  isDefaultOutput: boolean;
  dataxDataType: string;
}

/**
 * Build the projection list for the outer SELECT.
 * @param columns All columns from metadata
 * @param selectedAliases Optional subset of aliases the user wants (column picker)
 * @returns Array of quoted column expressions like '"ALIAS" AS "ALIAS"'
 */
export function buildProjection(
  columns: ColumnMeta[],
  selectedAliases?: string[]
): string[] {
  const selectables = columns.filter((c) => c.isSelectable);

  const toSelect = selectedAliases && selectedAliases.length > 0
    ? selectables.filter((c) => selectedAliases.includes(c.resultAlias))
    : selectedAliases !== undefined && selectedAliases.length === 0
      ? []
      : selectables.filter((c) => c.isDefaultOutput);

  return toSelect.map((c) => {
    if (!isValidIdentifier(c.resultAlias)) {
      throw new Error(`Invalid column alias: ${c.resultAlias}`);
    }
    const quoted = quoteIdentifier(c.resultAlias);
    return `${quoted} AS ${quoted}`;
  });
}

/**
 * Build a COUNT(*) projection for the count query.
 */
export function buildCountProjection(): string {
  return 'COUNT(*) AS "TOTAL"';
}
