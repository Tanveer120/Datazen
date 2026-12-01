/**
 * 13 — SQL Corpus Validation (Wrap Probe)
 *
 * For each query in tests/fixtures/sql-corpus/, mechanically test:
 * 1. Does it wrap? SELECT * FROM (q) WHERE 1=0 succeeds?
 * 2. Does the describe run return usable columns?
 * 3. Are all output types supported?
 * 4. Does an outer predicate on each candidate filter column execute?
 * 5. Classify: WRAP-CLEAN / WRAP-PERF-CAVEAT / PLACEHOLDER-REQUIRED / UNSUPPORTED
 */

import oracledb from "oracledb";
import { readdir, readFile } from "fs/promises";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CORPUS_DIR = resolve(__dirname, "../fixtures/sql-corpus");

logHeader("13", "SQL Corpus Validation — Wrap Probe");

// Unsupported Oracle types for DataX V1
const UNSUPPORTED_TYPES = new Set(["BLOB", "RAW", "LONG", "OBJECT", "COLLECTION", "NCLOB", "BFILE", "ROWID"]);

// Result interface
interface CorpusResult {
  file: string;
  wrapClean: boolean;
  columnCount: number;
  columns: { name: string; dbType: string; nullable: boolean; supported: boolean }[];
  unsupportedColumns: string[];
  duplicateNames: string[];
  expressionNames: string[];
  classification: "WRAP-CLEAN" | "WRAP-PERF-CAVEAT" | "PLACEHOLDER-REQUIRED" | "UNSUPPORTED";
  wrapError?: string;
  describeError?: string;
  filterTestResults: { column: string; success: boolean; error?: string }[];
}

async function loadCorpus(): Promise<{ name: string; sql: string }[]> {
  try {
    const files = await readdir(CORPUS_DIR);
    const sqlFiles = files.filter(f => f.endsWith(".sql"));

    if (sqlFiles.length === 0) {
      logWarning(`No .sql files found in ${CORPUS_DIR}`);
      logWarning("Creating sample corpus files for reference...");
      await createSampleCorpus();
      const files2 = await readdir(CORPUS_DIR);
      return files2
        .filter(f => f.endsWith(".sql"))
        .map(f => ({ name: f.replace(".sql", ""), sql: "" })); // re-read below
    }

    const corpus: { name: string; sql: string }[] = [];
    for (const file of sqlFiles) {
      const sql = await readFile(join(CORPUS_DIR, file), "utf-8");
      corpus.push({ name: file.replace(".sql", ""), sql: sql.trim() });
    }
    return corpus;
  } catch {
    await createSampleCorpus();
    return [];
  }
}

async function createSampleCorpus(): Promise<void> {
  const samples = [
    {
      name: "01-simple-select.sql",
      sql: `SELECT c.CUSTOMER_NAME, c.POLICY_NO, c.PREMIUM, c.BRANCH, c.STATUS, c.POLICY_DATE
FROM RPT_POLICY_V c
WHERE c.BRANCH = 'Mumbai'`,
    },
    {
      name: "02-cte-query.sql",
      sql: `WITH branch_stats AS (
  SELECT BRANCH, COUNT(*) AS POLICY_COUNT, SUM(PREMIUM) AS TOTAL_PREMIUM
  FROM RPT_POLICY_V
  GROUP BY BRANCH
)
SELECT bs.BRANCH, bs.POLICY_COUNT, bs.TOTAL_PREMIUM
FROM branch_stats bs
ORDER BY bs.TOTAL_PREMIUM DESC`,
    },
    {
      name: "03-join-query.sql",
      sql: `SELECT c.CUSTOMER_NAME, c.POLICY_NO, c.PREMIUM, b.BRANCH_NAME, c.STATUS
FROM RPT_POLICY_V c
LEFT JOIN RPT_BRANCH_V b ON c.BRANCH_CODE = b.BRANCH_CODE
WHERE c.STATUS IN ('Active', 'Pending')`,
    },
    {
      name: "04-analytic-query.sql",
      sql: `SELECT c.CUSTOMER_NAME, c.POLICY_NO, c.PREMIUM, c.BRANCH,
  ROW_NUMBER() OVER (PARTITION BY c.BRANCH ORDER BY c.PREMIUM DESC) AS RANK_IN_BRANCH
FROM RPT_POLICY_V c
WHERE c.STATUS = 'Active'`,
    },
    {
      name: "05-aggregate.sql",
      sql: `SELECT c.BRANCH, c.STATUS, COUNT(*) AS CNT, AVG(c.PREMIUM) AS AVG_PREMIUM
FROM RPT_POLICY_V c
GROUP BY c.BRANCH, c.STATUS
HAVING COUNT(*) > 10`,
    },
  ];

  const { writeFile, mkdir } = await import("fs/promises");
  await mkdir(CORPUS_DIR, { recursive: true });

  for (const s of samples) {
    await writeFile(join(CORPUS_DIR, s.name), s.sql);
  }
  logResult("Sample corpus created", `${samples.length} files in ${CORPUS_DIR}`);
}

async function probeQuery(conn: oracledb.Connection, name: string, sql: string): Promise<CorpusResult> {
  const result: CorpusResult = {
    file: name,
    wrapClean: false,
    columnCount: 0,
    columns: [],
    unsupportedColumns: [],
    duplicateNames: [],
    expressionNames: [],
    classification: "UNSUPPORTED",
    filterTestResults: [],
  };

  // Step 1: Test wrapping with WHERE 1=0
  const wrapSql = `SELECT * FROM (${sql}) "DX_BASE" WHERE 1 = 0`;
  try {
    const describeResult = await conn.execute(
      wrapSql,
      [],
      { maxRows: 0 }
    );

    const metaData = describeResult.metaData;
    if (!metaData || metaData.length === 0) {
      result.describeError = "No columns returned";
      return result;
    }

    result.columnCount = metaData.length;
    const nameCount = new Map<string, number>();

    for (const col of metaData) {
      const colName = col.name || "UNKNOWN";
      const dbTypeName = col.dbTypeName || "UNKNOWN";
      const isUnsupported = UNSUPPORTED_TYPES.has(dbTypeName);
      const isExpression = /[^A-Z0-9_$#]/.test(colName) || colName.length > 30;

      nameCount.set(colName, (nameCount.get(colName) || 0) + 1);

      result.columns.push({
        name: colName,
        dbType: dbTypeName,
        nullable: col.nullable ?? false,
        supported: !isUnsupported,
      });

      if (isUnsupported) result.unsupportedColumns.push(colName);
      if (isExpression) result.expressionNames.push(colName);
    }

    // Check duplicates
    for (const [name, count] of nameCount) {
      if (count > 1) result.duplicateNames.push(name);
    }

    result.wrapClean = true;
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    result.wrapError = `ORA-${oraErr.errorNum}: ${oraErr.message?.substring(0, 200)}`;
    return result;
  }

  // Step 2: Test wrapping with ORDER BY (common issue)
  const wrapWithOrderSql = `SELECT * FROM (${sql}) "DX_BASE" WHERE 1 = 0 ORDER BY 1`;
  try {
    await conn.execute(wrapWithOrderSql, [], { maxRows: 0 });
  } catch {
    // ORDER BY inside the wrap can fail — this is a performance caveat
    result.classification = "WRAP-PERF-CAVEAT";
  }

  // Step 3: Test outer predicates on each filterable column
  const testableColumns = result.columns
    .filter(c => c.supported && !c.expressionNames)
    .slice(0, 5); // Test first 5 columns

  for (const col of testableColumns) {
    try {
      const filterSql = `SELECT * FROM (${sql}) "DX_BASE" WHERE "DX_BASE"."${col.name}" IS NOT NULL AND ROWNUM <= 1`;
      await conn.execute(filterSql, [], { maxRows: 0 });
      result.filterTestResults.push({ column: col.name, success: true });
    } catch (err: unknown) {
      const oraErr = err as { errorNum?: number; message?: string };
      result.filterTestResults.push({
        column: col.name,
        success: false,
        error: `ORA-${oraErr.errorNum}`,
      });
    }
  }

  // Step 4: Determine classification
  if (!result.wrapClean) {
    result.classification = "UNSUPPORTED";
  } else if (result.unsupportedColumns.length > 0) {
    result.classification = "UNSUPPORTED";
  } else if (result.duplicateNames.length > 0 || result.expressionNames.length > 0) {
    result.classification = "WRAP-PERF-CAVEAT";
  } else if (result.filterTestResults.some(r => !r.success)) {
    result.classification = "WRAP-PERF-CAVEAT";
  } else if (result.classification !== "WRAP-PERF-CAVEAT") {
    result.classification = "WRAP-CLEAN";
  }

  return result;
}

// ── Main ──────────────────────────────────────────────────────

let conn: oracledb.Connection | undefined;
try {
  const corpus = await loadCorpus();

  if (corpus.length === 0) {
    logWarning("No SQL corpus queries found. Add .sql files to tests/fixtures/sql-corpus/");
    logWarning("Skipping wrap probe — add real queries and re-run.");
    process.exit(0);
  }

  logResult("Corpus size", `${corpus.length} queries`);

  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const results: CorpusResult[] = [];
  const classifications = new Map<string, number>();

  for (const { name, sql } of corpus) {
    console.log(`\n  Probing: ${name}`);
    const result = await probeQuery(conn, name, sql);
    results.push(result);

    classifications.set(result.classification, (classifications.get(result.classification) || 0) + 1);

    console.log(`    Classification: ${result.classification}`);
    console.log(`    Columns: ${result.columnCount}`);
    if (result.unsupportedColumns.length > 0) {
      console.log(`    Unsupported: ${result.unsupportedColumns.join(", ")}`);
    }
    if (result.wrapError) {
      console.log(`    Wrap error: ${result.wrapError}`);
    }
  }

  // Summary
  console.log(`\n${"=".repeat(60)}`);
  console.log("  SQL CORPUS CLASSIFICATION SUMMARY");
  console.log(`${"=".repeat(60)}`);

  for (const [cls, count] of classifications) {
    const pct = ((count / corpus.length) * 100).toFixed(0);
    console.log(`  ${cls.padEnd(25)} ${String(count).padStart(3)} (${pct}%)`);
  }

  const supportable = (classifications.get("WRAP-CLEAN") || 0) +
    (classifications.get("WRAP-PERF-CAVEAT") || 0) +
    (classifications.get("PLACEHOLDER-REQUIRED") || 0);
  const supportPct = ((supportable / corpus.length) * 100).toFixed(0);

  console.log(`\n  Supportable: ${supportable}/${corpus.length} (${supportPct}%)`);

  if (Number(supportPct) >= 90) {
    logSuccess(`GATE PASSED: ${supportPct}% ≥ 90% supportable`);
  } else {
    logFail(`GATE FAILED: ${supportPct}% < 90% supportable — hold design review before Phase 4`);
    process.exitCode = 1;
  }

  console.log(`${"=".repeat(60)}\n`);

} catch (err) {
  logFail(`Corpus validation failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
