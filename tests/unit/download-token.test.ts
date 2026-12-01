import { describe, it, expect } from "vitest";
import {
  generateDownloadToken,
  consumeDownloadToken,
} from "../../apps/api/src/services/downloadToken.js";

describe("download token service", () => {
  it("generates a non-empty token string", () => {
    const token = generateDownloadToken({
      reportId: 1,
      versionId: 10,
      userId: 42,
    });
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);
  });

  it("consumes a valid token and returns the payload", () => {
    const payload = {
      reportId: 7,
      versionId: 20,
      userId: 3,
      parameters: { P_OWNER: "SCOTT" },
      sorts: [{ alias: "NAME", direction: "ASC" as const }],
      selectedColumns: ["NAME", "TYPE"],
    };
    const token = generateDownloadToken(payload);
    const result = consumeDownloadToken(token);
    expect(result).toEqual(payload);
  });

  it("returns null for an invalid token", () => {
    const result = consumeDownloadToken("completely-invalid-token");
    expect(result).toBeNull();
  });

  it("returns null for a used token (single-use)", () => {
    const token = generateDownloadToken({ reportId: 1, versionId: 1, userId: 1 });
    const first = consumeDownloadToken(token);
    expect(first).not.toBeNull();

    const second = consumeDownloadToken(token);
    expect(second).toBeNull();
  });

  it("generates unique tokens for different payloads", () => {
    const t1 = generateDownloadToken({ reportId: 1, versionId: 1, userId: 1 });
    const t2 = generateDownloadToken({ reportId: 2, versionId: 2, userId: 2 });
    expect(t1).not.toBe(t2);
  });

  it("preserves all payload fields through round-trip", () => {
    const payload = {
      reportId: 99,
      versionId: 500,
      userId: 7,
      parameters: { P_DATE_START: "2024-01-01", P_DATE_END: "2024-12-31" },
      filterTree: {
        type: "group" as const,
        logic: "AND" as const,
        children: [
          { type: "condition" as const, fieldKey: "STATUS", operator: "EQ", value: "ACTIVE" },
        ],
      },
      sorts: [
        { alias: "CREATED_AT", direction: "DESC" as const },
        { alias: "NAME", direction: "ASC" as const },
      ],
      selectedColumns: ["ID", "NAME", "STATUS", "CREATED_AT"],
    };
    const token = generateDownloadToken(payload);
    const result = consumeDownloadToken(token);
    expect(result).toEqual(payload);
  });
});
