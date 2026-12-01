import { describe, it, expect } from "vitest";
import { computePagination } from "../../apps/api/src/domain/compiler/pagination.js";

describe("Pagination", () => {
  it("computes offset for page 1", () => {
    expect(computePagination({ page: 1, pageSize: 50 })).toEqual({ offset: 0, limit: 50 });
  });

  it("computes offset for page 2", () => {
    expect(computePagination({ page: 2, pageSize: 50 })).toEqual({ offset: 50, limit: 50 });
  });

  it("clamps page to minimum 1", () => {
    expect(computePagination({ page: 0, pageSize: 50 })).toEqual({ offset: 0, limit: 50 });
    expect(computePagination({ page: -5, pageSize: 50 })).toEqual({ offset: 0, limit: 50 });
  });

  it("clamps pageSize to max 500", () => {
    expect(computePagination({ page: 1, pageSize: 1000 })).toEqual({ offset: 0, limit: 500 });
  });

  it("clamps pageSize to minimum 1", () => {
    expect(computePagination({ page: 1, pageSize: 0 })).toEqual({ offset: 0, limit: 1 });
    expect(computePagination({ page: 1, pageSize: -10 })).toEqual({ offset: 0, limit: 1 });
  });
});
