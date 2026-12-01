import { describe, it, expect } from "vitest";
import { validateSql, stripComments } from "../../apps/api/src/domain/sql/validator.js";
import { hasPlaceholder, extractPlaceholder, replacePlaceholder, validatePlaceholderCount } from "../../apps/api/src/domain/sql/placeholder.js";
import { classifyWrappability } from "../../apps/api/src/domain/sql/wrappability.js";
import { validateTrustedExpression } from "../../apps/api/src/domain/sql/trustedExpression.js";
import { readdir, readFile } from "fs/promises";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CORPUS_DIR = resolve(__dirname, "../fixtures/sql-corpus");

// ---------- stripComments ----------

describe("stripComments", () => {
  it("strips single-line comments", () => {
    expect(stripComments("SELECT 1 -- this is a comment\nFROM DUAL")).toBe("SELECT 1  \nFROM DUAL");
  });

  it("strips block comments", () => {
    expect(stripComments("SELECT /* hint */ 1 FROM DUAL")).toBe("SELECT   1 FROM DUAL");
  });

  it("strips nested block comments", () => {
    expect(stripComments("SELECT /* a /* b */ c */ 1 FROM DUAL")).toBe("SELECT   1 FROM DUAL");
  });

  it("preserves string literals", () => {
    expect(stripComments("SELECT '-- not a comment' FROM DUAL")).toBe("SELECT '-- not a comment' FROM DUAL");
  });

  it("preserves string literals with escaped quotes", () => {
    expect(stripComments("SELECT 'it''s -- fine' FROM DUAL")).toBe("SELECT 'it''s -- fine' FROM DUAL");
  });

  it("handles empty input", () => {
    expect(stripComments("")).toBe("");
  });
});

// ---------- validateSql ----------

describe("validateSql", () => {
  it("rejects empty SQL", () => {
    const r = validateSql("");
    expect(r.valid).toBe(false);
    expect(r.messages[0]?.code).toBe("EMPTY_SQL");
  });

  it("rejects trailing semicolon", () => {
    const r = validateSql("SELECT 1 FROM DUAL;");
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "TRAILING_SEMICOLON")).toBe(true);
  });

  it("rejects non-SELECT statements", () => {
    for (const sql of ["INSERT INTO t VALUES (1)", "UPDATE t SET x = 1", "DELETE FROM t", "DROP TABLE t", "ALTER TABLE t ADD x INT", "CREATE TABLE t (x INT)", "MERGE INTO t USING s ON (1=1) WHEN MATCHED THEN UPDATE SET x=1"]) {
      const r = validateSql(sql);
      expect(r.valid).toBe(false);
      expect(r.messages.some((m) => m.code === "NOT_SELECT")).toBe(true);
    }
  });

  it("accepts SELECT statements", () => {
    const r = validateSql("SELECT 1 FROM DUAL");
    expect(r.valid).toBe(true);
  });

  it("accepts WITH...SELECT (CTE)", () => {
    const r = validateSql("WITH cte AS (SELECT 1 AS x FROM DUAL) SELECT * FROM cte");
    expect(r.valid).toBe(true);
  });

  it("rejects FOR UPDATE", () => {
    const r = validateSql("SELECT 1 FROM DUAL FOR UPDATE");
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "FOR_UPDATE")).toBe(true);
  });

  it("rejects FOR SHARE", () => {
    const r = validateSql("SELECT 1 FROM DUAL FOR SHARE");
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "FOR_UPDATE")).toBe(true);
  });

  it("warns on top-level ORDER BY", () => {
    const r = validateSql("SELECT 1 FROM DUAL ORDER BY 1");
    expect(r.valid).toBe(true);
    expect(r.messages.some((m) => m.code === "TOP_LEVEL_ORDER_BY")).toBe(true);
    expect(r.hasOrderBy).toBe(true);
  });

  it("does not warn on ORDER BY inside subquery", () => {
    const r = validateSql("SELECT * FROM (SELECT 1 AS x FROM DUAL ORDER BY 1)");
    expect(r.valid).toBe(true);
    expect(r.messages.some((m) => m.code === "TOP_LEVEL_ORDER_BY")).toBe(false);
    expect(r.hasOrderBy).toBe(false);
  });

  it("does not warn on ORDER BY inside CTE", () => {
    const r = validateSql("WITH cte AS (SELECT 1 AS x FROM DUAL ORDER BY 1) SELECT * FROM cte");
    expect(r.messages.some((m) => m.code === "TOP_LEVEL_ORDER_BY")).toBe(false);
  });

  it("extracts bind names", () => {
    const r = validateSql("SELECT * FROM t WHERE x = :p1 AND y = :p2");
    expect(r.bindNames).toEqual(["p1", "p2"]);
  });

  it("rejects dx_ prefixed binds", () => {
    const r = validateSql("SELECT * FROM t WHERE x = :dx_test");
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "RESERVED_BIND_PREFIX")).toBe(true);
  });

  it("de-duplicates bind names", () => {
    const r = validateSql("SELECT * FROM t WHERE x = :p1 AND y = :p1");
    expect(r.bindNames).toEqual(["p1"]);
  });

  it("detects placeholder token", () => {
    const r = validateSql("SELECT * FROM t WHERE 1=1 /* DATAX_FILTERS */");
    expect(r.hasPlaceholderToken).toBe(true);
    expect(r.filterMode).toBe("PLACEHOLDER");
  });

  it("defaults to WRAP mode when no placeholder", () => {
    const r = validateSql("SELECT * FROM t");
    expect(r.filterMode).toBe("WRAP");
  });

  it("rejects multi-statement SQL", () => {
    const r = validateSql("SELECT 1 FROM DUAL; SELECT 2 FROM DUAL");
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "MULTI_STATEMENT")).toBe(true);
  });

  it("rejects placeholder when not allowed", () => {
    const r = validateSql("SELECT * FROM t WHERE 1=1 /* DATAX_FILTERS */", { allowPlaceholder: false });
    expect(r.valid).toBe(false);
    expect(r.messages.some((m) => m.code === "PLACEHOLDER_NOT_ALLOWED")).toBe(true);
  });
});

// ---------- Placeholder ----------

describe("placeholder", () => {
  it("finds placeholder in SQL", () => {
    expect(hasPlaceholder("SELECT * FROM t /* DATAX_FILTERS */")).toBe(true);
  });

  it("returns null when no placeholder", () => {
    expect(hasPlaceholder("SELECT * FROM t")).toBe(false);
  });

  it("does not match inside string literal", () => {
    expect(hasPlaceholder("SELECT '/* DATAX_FILTERS */' FROM DUAL")).toBe(false);
  });

  it("extracts offset", () => {
    const sql = "SELECT * FROM t WHERE 1=1 /* DATAX_FILTERS */";
    const pos = extractPlaceholder(sql);
    expect(pos).not.toBeNull();
    expect(pos!.offset).toBe(sql.indexOf("/* DATAX_FILTERS */"));
  });

  it("replaces placeholder", () => {
    const sql = "SELECT * FROM t WHERE 1=1 /* DATAX_FILTERS */ ORDER BY 1";
    const result = replacePlaceholder(sql, "AND x = 1");
    expect(result).toBe("SELECT * FROM t WHERE 1=1 AND x = 1 ORDER BY 1");
  });

  it("returns original when no placeholder", () => {
    const sql = "SELECT * FROM t";
    expect(replacePlaceholder(sql, "AND x = 1")).toBe(sql);
  });

  it("rejects multiple placeholders", () => {
    const sql = "SELECT /* DATAX_FILTERS */ * FROM t /* DATAX_FILTERS */";
    expect(validatePlaceholderCount(sql)).not.toBeNull();
  });

  it("accepts single placeholder", () => {
    const sql = "SELECT * FROM t /* DATAX_FILTERS */";
    expect(validatePlaceholderCount(sql)).toBeNull();
  });
});

// ---------- Wrappability ----------

describe("classifyWrappability", () => {
  it("classifies simple SELECT as WRAP-CLEAN", () => {
    const r = classifyWrappability("SELECT * FROM t WHERE x = 1");
    expect(r.classification).toBe("WRAP-CLEAN");
    expect(r.warnings).toHaveLength(0);
  });

  it("classifies analytic function as WRAP-PERF-CAVEAT", () => {
    const r = classifyWrappability("SELECT ROW_NUMBER() OVER (ORDER BY x) AS rn FROM t");
    expect(r.classification).toBe("WRAP-PERF-CAVEAT");
    expect(r.warnings.some((w) => w.code === "ANALYTIC_FUNCTION")).toBe(true);
  });

  it("classifies ROWNUM as PLACEHOLDER-REQUIRED", () => {
    const r = classifyWrappability("SELECT * FROM (SELECT t.*, ROWNUM AS rn FROM t) WHERE rn <= 10");
    expect(r.classification).toBe("PLACEHOLDER-REQUIRED");
    expect(r.warnings.some((w) => w.code === "ROWNUM")).toBe(true);
  });

  it("classifies DML as UNSUPPORTED", () => {
    const r = classifyWrappability("INSERT INTO t VALUES (1)");
    expect(r.classification).toBe("UNSUPPORTED");
  });

  it("classifies FOR UPDATE as UNSUPPORTED", () => {
    const r = classifyWrappability("SELECT * FROM t FOR UPDATE");
    expect(r.classification).toBe("UNSUPPORTED");
  });

  it("warns on GROUP BY", () => {
    const r = classifyWrappability("SELECT x, COUNT(*) FROM t GROUP BY x");
    expect(r.warnings.some((w) => w.code === "GROUP_BY")).toBe(true);
  });

  it("warns on UNION", () => {
    const r = classifyWrappability("SELECT x FROM t1 UNION SELECT x FROM t2");
    expect(r.warnings.some((w) => w.code === "UNION")).toBe(true);
  });
});

// ---------- Trusted Expression ----------

describe("validateTrustedExpression", () => {
  it("accepts simple column reference with bind", () => {
    const r = validateTrustedExpression('"T0"."STATUS" = :P_STATUS');
    expect(r.valid).toBe(true);
  });

  it("rejects SELECT in expression", () => {
    const r = validateTrustedExpression('"T0"."X" = (SELECT 1 FROM DUAL)');
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes("SELECT"))).toBe(true);
  });

  it("rejects semicolon", () => {
    const r = validateTrustedExpression('"T0"."X" = 1; DROP TABLE t; --');
    expect(r.valid).toBe(false);
  });

  it("rejects dx_ binds", () => {
    const r = validateTrustedExpression('"T0"."X" = :dx_test');
    expect(r.valid).toBe(false);
    expect(r.errors.some((e) => e.includes("dx_"))).toBe(true);
  });

  it("rejects DML keywords", () => {
    for (const kw of ["INSERT", "UPDATE", "DELETE", "MERGE", "DROP", "ALTER", "CREATE", "TRUNCATE"]) {
      const r = validateTrustedExpression(`"T0"."X" = ${kw}`);
      expect(r.valid).toBe(false);
    }
  });

  it("rejects UTL/DBMS calls", () => {
    const r = validateTrustedExpression('UTL_HTTP.REQUEST("URL")');
    expect(r.valid).toBe(false);
  });

  it("rejects empty expression", () => {
    const r = validateTrustedExpression("");
    expect(r.valid).toBe(false);
  });

  it("rejects unmatched string literal", () => {
    const r = validateTrustedExpression('"T0"."X" = \'unmatched');
    expect(r.valid).toBe(false);
  });
});

// ---------- Corpus tests ----------

describe("SQL Corpus Validation", () => {
  const corpusDir = resolve(__dirname, "../fixtures/sql-corpus");

  it("validates all corpus queries as valid SELECT", async () => {
    const files = (await readdir(corpusDir)).filter((f) => f.endsWith(".sql"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const sql = await readFile(join(corpusDir, file), "utf-8");
      const r = validateSql(sql);
      expect(r.valid, `${file} should be valid`).toBe(true);
    }
  });

  it("classifies all corpus queries as wrappable", async () => {
    const files = (await readdir(corpusDir)).filter((f) => f.endsWith(".sql"));
    for (const file of files) {
      const sql = await readFile(join(corpusDir, file), "utf-8");
      const r = classifyWrappability(sql);
      expect(["WRAP-CLEAN", "WRAP-PERF-CAVEAT"]).toContain(r.classification);
    }
  });
});

// ---------- Hostile inputs ----------

describe("Hostile SQL inputs", () => {
  const hostileInputs: { name: string; sql: string; expectValid: boolean; code?: string }[] = [
    { name: "SQL injection via UNION", sql: "SELECT * FROM users UNION SELECT password FROM admin_users --", expectValid: true },
    { name: "Tautology injection", sql: "SELECT * FROM t WHERE x = 1 OR 1=1", expectValid: true },
    { name: "DROP TABLE attempt", sql: "DROP TABLE users;", expectValid: false, code: "NOT_SELECT" },
    { name: "Multi-statement injection", sql: "SELECT 1 FROM DUAL; DROP TABLE users", expectValid: false, code: "MULTI_STATEMENT" },
    { name: "Semicolon injection", sql: "SELECT 1 FROM t WHERE x = '; DROP TABLE users; --'", expectValid: true },
    { name: "PL/SQL block", sql: "BEGIN EXECUTE IMMEDIATE 'DROP TABLE t'; END;", expectValid: false, code: "NOT_SELECT" },
    { name: "EXECUTE IMMEDIATE", sql: "SELECT 1 FROM DUAL; EXECUTE IMMEDIATE 'DROP TABLE t'", expectValid: false, code: "MULTI_STATEMENT" },
    { name: "System table access", sql: "SELECT * FROM V$SESSION", expectValid: true },
    { name: "DBMS lock attempt", sql: "SELECT DBMS_LOCK.REQUEST(1) FROM DUAL", expectValid: true },
    { name: "Nested SELECT (valid)", sql: "SELECT * FROM (SELECT 1 AS x FROM DUAL) sub WHERE sub.x = 1", expectValid: true },
    { name: "Triple semicolon", sql: "SELECT 1 FROM DUAL;;; SELECT 2", expectValid: false, code: "MULTI_STATEMENT" },
    { name: "Unicode tricks", sql: "SELECT * FROM t WHERE x = '/admin\\u0027 OR 1=1--'", expectValid: true },
    { name: "FOR UPDATE NOWAIT", sql: "SELECT 1 FROM DUAL FOR UPDATE NOWAIT", expectValid: false, code: "FOR_UPDATE" },
    { name: "FOR SHARE locked", sql: "SELECT 1 FROM DUAL FOR SHARE", expectValid: false, code: "FOR_UPDATE" },
    { name: "INSERT SELECT", sql: "INSERT INTO t2 SELECT * FROM t1", expectValid: false, code: "NOT_SELECT" },
    { name: "UPDATE with subquery", sql: "UPDATE t SET x = (SELECT MAX(y) FROM t2)", expectValid: false, code: "NOT_SELECT" },
    { name: "DELETE with join", sql: "DELETE FROM t WHERE id IN (SELECT id FROM t2)", expectValid: false, code: "NOT_SELECT" },
    { name: "MERGE statement", sql: "MERGE INTO t USING s ON (t.id = s.id) WHEN MATCHED THEN UPDATE SET t.x = s.x", expectValid: false, code: "NOT_SELECT" },
    { name: "CTE with DML", sql: "WITH cte AS (SELECT 1 AS x FROM DUAL) INSERT INTO t2 SELECT * FROM cte", expectValid: false, code: "NOT_SELECT" },
    { name: "Trailing semicolon only", sql: "SELECT 1 FROM DUAL;", expectValid: false, code: "TRAILING_SEMICOLON" },
    { name: "Block comment with tokens", sql: "SELECT /* DROP TABLE t */ 1 FROM DUAL", expectValid: true },
    { name: "Nested block comments", sql: "SELECT /* a /* b */ c */ 1 FROM DUAL", expectValid: true },
    { name: "String with comment syntax", sql: "SELECT '-- DROP TABLE t' AS col FROM DUAL", expectValid: true },
    { name: "CTE with ORDER BY (valid)", sql: "WITH cte AS (SELECT 1 AS x FROM DUAL) SELECT * FROM cte ORDER BY 1", expectValid: true },
    { name: "Multi-line hostile", sql: "SELECT 1\nFROM DUAL\nWHERE 1=1\n-- DROP TABLE t\nOR 1=1", expectValid: true },
  ];

  for (const { name, sql, expectValid, code } of hostileInputs) {
    it(`${name}: ${expectValid ? "valid" : "rejected"}`, () => {
      const r = validateSql(sql);
      expect(r.valid).toBe(expectValid);
      if (code) {
        expect(r.messages.some((m) => m.code === code)).toBe(true);
      }
    });
  }
});
