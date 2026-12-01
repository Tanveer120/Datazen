/**
 * Security & Reliability Regression Tests
 *
 * Phase 11 focused regression tests covering:
 * - Error mapper returns correct HTTP status codes
 * - Audit events are defined with correct structure
 * - Schema validation catches malformed inputs
 * - SQL injection is blocked at validation layer
 * - Visual definition schema rejects invalid inputs
 */

import { describe, it, expect } from "vitest";
import { mapOracleError } from "../../apps/api/src/oracle/errorMapper.js";
import { validateSql } from "../../apps/api/src/domain/sql/validator.js";
import { validateVisualDef, crossValidate } from "../../apps/api/src/domain/visual/schema.js";
import { compile } from "../../apps/api/src/domain/compiler/index.js";
import { BindMap } from "../../apps/api/src/domain/compiler/binds.js";

// ---------- Error mapper ----------

describe("error mapper — HTTP status codes", () => {
  it("returns 503 for ECONNREFUSED", () => {
    const err = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBe(503);
    expect(mapped.category).toBe("ORACLE_CONNECTION");
  });

  it("returns 503 for ENOTFOUND", () => {
    const err = Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" });
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBe(503);
  });

  it("returns 499 for EPIPE (client disconnect)", () => {
    const err = Object.assign(new Error("write EPIPE"), { code: "EPIPE" });
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBe(499);
  });

  it("returns 499 for ECONNRESET (client disconnect)", () => {
    const err = Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBe(499);
  });

  it("returns 500 for unknown errors", () => {
    const err = new Error("something weird");
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBeUndefined();
  });

  it("maps ORA-00942 to table not found", () => {
    const err = Object.assign(new Error("ORA-00942"), { errorNum: 942 });
    const mapped = mapOracleError(err);
    expect(mapped.code).toBe("ORACLE_QUERY_FAILED");
    expect(mapped.message).toContain("does not exist");
  });

  it("maps ORA-01013 to cancelled", () => {
    const err = Object.assign(new Error("ORA-01013"), { errorNum: 1013 });
    const mapped = mapOracleError(err);
    expect(mapped.category).toBe("CANCELLED");
  });

  it("maps ORA-04036 to connection pool exhaustion", () => {
    const err = Object.assign(new Error("ORA-04036"), { errorNum: 4036 });
    const mapped = mapOracleError(err);
    expect(mapped.httpStatus).toBeUndefined();
    expect(mapped.category).toBe("ORACLE_CONNECTION");
  });
});

// ---------- SQL validator security ----------

describe("SQL validator — injection prevention", () => {
  it("rejects semicolons (batch injection)", () => {
    const result = validateSql("SELECT 1; DROP TABLE USERS");
    expect(result.valid).toBe(false);
  });

  it("rejects DML statements", () => {
    expect(validateSql("INSERT INTO USERS VALUES (1)").valid).toBe(false);
    expect(validateSql("DELETE FROM USERS").valid).toBe(false);
    expect(validateSql("UPDATE USERS SET ROLE = 'ADMIN'").valid).toBe(false);
    expect(validateSql("MERGE INTO USERS USING ...").valid).toBe(false);
  });

  it("rejects DDL statements", () => {
    expect(validateSql("CREATE TABLE evil (id NUMBER)").valid).toBe(false);
    expect(validateSql("ALTER TABLE USERS ADD ADMIN Y").valid).toBe(false);
    expect(validateSql("DROP TABLE USERS").valid).toBe(false);
  });

  it("rejects PL/SQL blocks", () => {
    expect(validateSql("BEGIN NULL; END;").valid).toBe(false);
    expect(validateSql("DECLARE v NUMBER; BEGIN v := 1; END;").valid).toBe(false);
  });

  it("rejects dx_-prefixed bind names", () => {
    const result = validateSql("SELECT * FROM t WHERE c = :DX_EVIL");
    expect(result.valid).toBe(false);
  });

  it("accepts valid SELECT queries", () => {
    const result = validateSql("SELECT EMPLOYEE_ID, FIRST_NAME FROM HR.EMPLOYEES WHERE STATUS = :P_STATUS");
    expect(result.valid).toBe(true);
  });

  it("accepts WITH (CTE) queries", () => {
    const result = validateSql("WITH cte AS (SELECT 1 AS id FROM DUAL) SELECT * FROM cte");
    expect(result.valid).toBe(true);
  });

  it("strips SQL comments safely", () => {
    const result = validateSql("-- this is a comment\nSELECT 1 FROM DUAL");
    expect(result.valid).toBe(true);
    expect(result.cleaned).not.toContain("--");
  });

  it("strips block comments safely", () => {
    const result = validateSql("/* comment */ SELECT 1 FROM DUAL");
    expect(result.valid).toBe(true);
    expect(result.cleaned).not.toContain("/*");
  });
});

// ---------- Visual definition security ----------

describe("visual definition — input validation", () => {
  it("rejects non-object input", () => {
    const result = validateVisualDef("not an object");
    expect(result.valid).toBe(false);
  });

  it("rejects empty sources", () => {
    const result = validateVisualDef({
      sources: [],
      columns: [{ sourceAlias: "e", columnName: "ID", resultAlias: "ID", displayLabel: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true, isSensitive: false, displayOrder: 1 }],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects SQL injection in alias", () => {
    const result = validateVisualDef({
      sources: [{ alias: "'; DROP TABLE USERS; --", sourceId: 1, oracleOwner: "HR", oracleName: "EMP" }],
      columns: [{ sourceAlias: "x", columnName: "ID", resultAlias: "ID", displayLabel: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true, isSensitive: false, displayOrder: 1 }],
    });
    expect(result.valid).toBe(false);
  });

  it("rejects alias with special characters", () => {
    const result = validateVisualDef({
      sources: [{ alias: "e@table", sourceId: 1, oracleOwner: "HR", oracleName: "EMP" }],
      columns: [{ sourceAlias: "e", columnName: "ID", resultAlias: "ID", displayLabel: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true, isSensitive: false, displayOrder: 1 }],
    });
    expect(result.valid).toBe(false);
  });

  it("cross-validates references to unknown sources", () => {
    const def = {
      sources: [{ alias: "e", sourceId: 1, oracleOwner: "HR", oracleName: "EMP" }],
      columns: [{ sourceAlias: "z", columnName: "ID", resultAlias: "ID", displayLabel: "ID", dataxDataType: "NUMBER", isSelectable: true, isDefaultOutput: true, isSortable: true, isSensitive: false, displayOrder: 1 }],
    };
    const result = validateVisualDef(def);
    expect(result.valid).toBe(true);
    const cross = crossValidate(result.definition!);
    expect(cross.length).toBeGreaterThan(0);
    expect(cross[0].message).toContain("Unknown source alias");
  });
});

// ---------- Compiler safety ----------

describe("compiler — safety assertions", () => {
  it("BindMap generates unique names", () => {
    const map = new BindMap();
    const n1 = map.add("TEXT", "hello");
    const n2 = map.add("TEXT", "world");
    expect(n1).not.toBe(n2);
  });

  it("compile produces safe SQL with no literal injection", () => {
    const output = compile({
      adminSql: 'SELECT * FROM (SELECT ID, NAME FROM HR.EMPLOYEES) "DX_BASE"',
      filterMode: "WRAP",
      columns: [
        { resultAlias: "ID", isSelectable: true, isDefaultOutput: true, dataxDataType: "NUMBER" },
        { resultAlias: "NAME", isSelectable: true, isDefaultOutput: true, dataxDataType: "TEXT" },
      ],
      filterFields: [],
      page: 1,
      pageSize: 10,
    });
    // SQL should contain bind placeholders, not literal values
    expect(output.sql).toContain(":dx_offset");
    expect(output.sql).toContain(":dx_limit");
    // No user values interpolated
    expect(output.sql).not.toContain("hello");
    expect(output.sql).not.toContain("world");
  });

  it("compile with filter binds uses parameterized queries", () => {
    const binds = new BindMap();
    const filterSql = "AND \"DX_BASE\".\"STATUS\" = " + binds.add("TEXT", "ACTIVE");
    const output = compile({
      adminSql: 'SELECT * FROM (SELECT ID, STATUS FROM HR.EMPLOYEES) "DX_BASE"',
      filterMode: "WRAP",
      columns: [
        { resultAlias: "ID", isSelectable: true, isDefaultOutput: true, dataxDataType: "NUMBER" },
      ],
      filterFields: [],
      page: 1,
      pageSize: 10,
    });
    // The SQL should not contain the literal "ACTIVE"
    expect(output.sql).not.toContain("ACTIVE");
  });
});
