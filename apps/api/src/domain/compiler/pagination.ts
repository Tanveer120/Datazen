/**
 * Pagination Compiler
 *
 * Generates OFFSET/FETCH bind parameters for Oracle pagination.
 */

export interface PaginationInput {
  page: number;
  pageSize: number;
  maxLimit?: number;
}

export interface PaginationOutput {
  offset: number;
  limit: number;
}

/**
 * Convert 1-based page number to 0-based offset.
 * Clamps to safe bounds.
 */
export function computePagination(input: PaginationInput): PaginationOutput {
  const page = Math.max(1, Math.floor(input.page));
  const maxLimit = input.maxLimit ?? 500;
  const pageSize = Math.min(maxLimit, Math.max(1, Math.floor(input.pageSize)));
  return {
    offset: (page - 1) * pageSize,
    limit: pageSize,
  };
}
