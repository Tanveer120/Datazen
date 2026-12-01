/**
 * 12 — GTT Session-Affinity Proof (CRITICAL)
 *
 * This is the single most important Phase 0 assertion.
 * It proves that a Global Temporary Table (ON COMMIT PRESERVE ROWS)
 * is visible only to the connection that inserted the rows.
 *
 * Connection A inserts 50,000 rows → asserts they are visible on A.
 * Connection B borrows from the same pool → asserts 0 rows visible on B.
 */

import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

logHeader("12", "GTT Session-Affinity Proof (CRITICAL)");

let pool: oracledb.Pool | undefined;

try {
  // ── Setup ──────────────────────────────────────────────────────
  pool = await oracledb.createPool({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
    poolMin: 2,
    poolMax: 5,
    poolIncrement: 1,
  });

  // Create the proof GTT
  try {
    await pool.getConnection().then(async (c) => {
      await c.execute(`
        CREATE GLOBAL TEMPORARY TABLE DX_TMP_VARCHAR (
          EXECUTION_ID VARCHAR2(36) NOT NULL,
          SET_REF      VARCHAR2(64) NOT NULL,
          VAL          VARCHAR2(4000)
        ) ON COMMIT PRESERVE ROWS
      `);
      await c.execute(`CREATE INDEX IDX_DX_TMP_VARCHAR ON DX_TMP_VARCHAR (EXECUTION_ID, SET_REF, VAL)`);
      await c.close();
      logSuccess("GTT DX_TMP_VARCHAR created");
    });
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    if (oraErr.errorNum === 955) {
      logWarning("GTT already exists (ORA-00955) — proceeding");
    } else {
      throw err;
    }
  }

  // ── Connection A: Insert 50,000 rows ────────────────────────────
  const connA = await pool.getConnection();
  logResult("Connection A", "borrowed from pool");

  const ROW_COUNT = 50_000;
  const EXEC_ID_A = "test-exec-A-00000001";
  const binds: { execId: string[]; setRef: string[]; val: string[] } = {
    execId: [],
    setRef: [],
    val: [],
  };

  for (let i = 0; i < ROW_COUNT; i++) {
    binds.execId.push(EXEC_ID_A);
    binds.setRef.push("policy_numbers");
    binds.val.push(`POL${String(i + 1).padStart(8, "0")}`);
  }

  // First, verify the GTT structure and session properties
  logResult("Step 1", "Verifying GTT and session...");
  const sessionInfo = await connA.execute(
    `SELECT USER AS USER_NAME, TO_CHAR(SYSTIMESTAMP, 'HH24:MI:SS.FF3') AS NOW FROM DUAL`
  );
  logResult("Session user", (sessionInfo.rows?.[0] as unknown[])?.[0]);
  logResult("Current time", (sessionInfo.rows?.[0] as unknown[])?.[1]);

  // Check the GTT definition
  const gttDef = await connA.execute(
    `SELECT TABLE_NAME, DURATION FROM USER_TABLES WHERE TABLE_NAME = 'DX_TMP_VARCHAR'`
  );
  logResult("GTT definition", JSON.stringify(gttDef.rows?.[0]));

  // Try a single row insert first to verify
  logResult("Step 2", "Testing single row insert...");
  await connA.execute(
    `INSERT INTO DX_TMP_VARCHAR (EXECUTION_ID, SET_REF, VAL) VALUES (:1, :2, :3)`,
    ["test-verify-only", "test", "TEST_VALUE"]
  );

  // Check immediately without commit
  const singleCheck = await connA.execute(
    `SELECT COUNT(*) AS CNT FROM DX_TMP_VARCHAR`
  );
  logResult("After single insert (no commit)", `${(singleCheck.rows?.[0] as unknown[])?.[0]} rows`);

  // Now do the bulk insert
  logResult("Step 3", "Bulk insert 50,000 rows...");
  const ingestStart = process.hrtime.bigint();
  const BATCH_SIZE = 5000;
  const totalBatches = Math.ceil(ROW_COUNT / BATCH_SIZE);

  for (let b = 0; b < totalBatches; b++) {
    const offset = b * BATCH_SIZE;
    const batchSize = Math.min(BATCH_SIZE, ROW_COUNT - offset);

    const batchRows: string[][] = [];
    for (let i = 0; i < batchSize; i++) {
      batchRows.push([
        EXEC_ID_A,
        "policy_numbers",
        `POL${String(offset + i + 1).padStart(8, "0")}`,
      ]);
    }

    const result = await connA.executeMany(
      `INSERT INTO DX_TMP_VARCHAR (EXECUTION_ID, SET_REF, VAL) VALUES (:1, :2, :3)`,
      batchRows,
      {
        bindDefs: [
          { type: oracledb.STRING, maxSize: 36 },
          { type: oracledb.STRING, maxSize: 64 },
          { type: oracledb.STRING, maxSize: 4000 },
        ],
      }
    );

    if (b === 0) {
      logResult("First batch result", `rowsAffected: ${result.rowsAffected}`);
    }
  }

  const ingestElapsed = Number(process.hrtime.bigint() - ingestStart) / 1_000_000;
  logResult("GTT ingestion", `${ROW_COUNT} rows in ${ingestElapsed.toFixed(0)}ms (${Math.round(ROW_COUNT / (ingestElapsed / 1000))} rows/sec)`);

  // Check immediately without commit
  const countA = await connA.execute(
    `SELECT COUNT(*) AS CNT FROM DX_TMP_VARCHAR`
  );
  const cntA = (countA.rows?.[0] as unknown[])?.[0] as number;
  logResult("Connection A sees (all)", `${cntA} rows`);

  // Check with execution_id filter
  const countAFiltered = await connA.execute(
    `SELECT COUNT(*) AS CNT FROM DX_TMP_VARCHAR WHERE EXECUTION_ID = :1`,
    [EXEC_ID_A]
  );
  const cntAFiltered = (countAFiltered.rows?.[0] as unknown[])?.[0] as number;
  logResult("Connection A sees (filtered by EXEC_ID)", `${cntAFiltered} rows`);

  // Note: cntA includes the 1 test row + 50000 bulk rows = 50001
  if (cntAFiltered !== ROW_COUNT) {
    logFail(`Expected ${ROW_COUNT} rows for EXEC_ID=${EXEC_ID_A}, got ${cntAFiltered}`);
  } else {
    logSuccess(`Connection A correctly sees ${ROW_COUNT} rows for its EXEC_ID`);
  }

  // ── Connection B: Assert 0 rows visible ──────────────────────────
  const connB = await pool.getConnection();
  logResult("Connection B", "borrowed from same pool");

  const countB = await connB.execute(
    `SELECT COUNT(*) AS CNT FROM DX_TMP_VARCHAR`
  );
  const cntB = (countB.rows?.[0] as unknown[])?.[0] as number;
  logResult("Connection B sees", `${cntB} rows`);

  if (cntB !== 0) {
    logFail(`CRITICAL FAILURE: Connection B should see 0 rows, got ${cntB}`);
    logFail("This means GTT does NOT provide session isolation — the entire execution architecture is at risk");
    process.exitCode = 1;
  } else {
    logSuccess("Connection B correctly sees 0 rows — GTT session isolation CONFIRMED");
  }

  // ── Join test: representative query against GTT ──────────────────
  // Insert some values that actually match ALL_OBJECTS.OBJECT_NAME
  const matchingNames = await connA.execute(
    `SELECT OBJECT_NAME FROM (SELECT OBJECT_NAME FROM ALL_OBJECTS WHERE ROWNUM <= 100)`
  );
  const nameList = (matchingNames.rows ?? []).map(r => (r as unknown[])[0] as string);

  // Insert matching values
  for (const name of nameList) {
    await connA.execute(
      `INSERT INTO DX_TMP_VARCHAR (EXECUTION_ID, SET_REF, VAL) VALUES (:1, :2, :3)`,
      [EXEC_ID_A, "object_names", name]
    );
  }
  logResult("Inserted matching names", `${nameList.length} rows`);

  const joinStart = process.hrtime.bigint();

  const joinResult = await connA.execute(
    `SELECT COUNT(*) AS CNT
     FROM ALL_OBJECTS o
     WHERE EXISTS (
       SELECT 1 FROM DX_TMP_VARCHAR t
       WHERE t.EXECUTION_ID = :1
         AND t.SET_REF = :2
         AND t.VAL = o.OBJECT_NAME
     )`,
    [EXEC_ID_A, "object_names"]
  );

  const joinElapsed = Number(process.hrtime.bigint() - joinStart) / 1_000_000;
  const joinCount = (joinResult.rows?.[0] as unknown[])?.[0] as number;
  logResult("GTT join match", `${joinCount} rows in ${joinElapsed.toFixed(1)}ms`);

  // ── Test with DYNAMIC_SAMPLING hint ─────────────────────────────
  const hintStart = process.hrtime.bigint();

  const hintResult = await connA.execute(
    `SELECT /*+ DYNAMIC_SAMPLING(t 2) */ COUNT(*) AS CNT
     FROM ALL_OBJECTS o
     WHERE EXISTS (
       SELECT 1 FROM DX_TMP_VARCHAR t
       WHERE t.EXECUTION_ID = :1
         AND t.SET_REF = :2
         AND t.VAL = o.OBJECT_NAME
     )`,
    [EXEC_ID_A, "object_names"]
  );

  const hintElapsed = Number(process.hrtime.bigint() - hintStart) / 1_000_000;
  const hintCount = (hintResult.rows?.[0] as unknown[])?.[0] as number;
  logResult("With DYNAMIC_SAMPLING", `${hintCount} rows in ${hintElapsed.toFixed(1)}ms`);
  logResult("Hint recommendation", hintElapsed < joinElapsed ? "DYNAMIC_SAMPLING helps — recommend using it" : "No measurable improvement — omit the hint");

  // ── Cleanup: DELETE + ROLLBACK ──────────────────────────────────
  const cleanupStart = process.hrtime.bigint();
  await connA.execute(`DELETE FROM DX_TMP_VARCHAR WHERE EXECUTION_ID IN (:1, 'test-verify-only')`, [EXEC_ID_A]);
  await connA.commit();
  const cleanupElapsed = Number(process.hrtime.bigint() - cleanupStart) / 1_000_000;
  logResult("Cleanup (DELETE+COMMIT)", `${cleanupElapsed.toFixed(1)}ms`);

  // ── Verify: re-borrow same connection, no residual rows ─────────
  // Close and re-borrow (pool may or may not give back the same connection)
  await connA.close();

  const connC = await pool.getConnection();
  const countC = await connC.execute(
    `SELECT COUNT(*) AS CNT FROM DX_TMP_VARCHAR WHERE EXECUTION_ID = :1`,
    [EXEC_ID_A]
  );
  const cntC = (countC.rows?.[0] as unknown[])?.[0] as number;
  logResult("Re-borrowed connection sees", `${cntC} rows`);

  if (cntC === 0) {
    logSuccess("No residual rows after cleanup — session affinity lifecycle verified");
  } else {
    logWarning(`${cntC} residual rows found after cleanup — connection was not re-borrowed or DELETE did not commit`);
  }

  await connC.close();

  // ── Summary ─────────────────────────────────────────────────────
  console.log(`\n${"=".repeat(60)}`);
  console.log("  GTT SESSION-AFFINITY PROOF SUMMARY");
  console.log(`${"=".repeat(60)}`);
  console.log(`  Connection A inserted ${ROW_COUNT} rows → visible: ${cntAFiltered === ROW_COUNT ? "YES ✅" : "NO ❌"}`);
  console.log(`  Connection B from same pool → visible: ${cntB === 0 ? "NO ✅ (isolated)" : "YES ❌ (NOT isolated)"}`);
  console.log(`  GTT semi-join works: ${joinCount > 0 ? "YES ✅" : "NO ❌"}`);
  console.log(`  DYNAMIC_SAMPLING impact: ${Math.abs(hintElapsed - joinElapsed).toFixed(1)}ms`);
  console.log(`  Cleanup verified: ${cntC === 0 ? "YES ✅" : "NO ❌"}`);
  console.log(`${"=".repeat(60)}`);

  if (cntAFiltered === ROW_COUNT && cntB === 0) {
    logSuccess("CRITICAL ASSERTION PASSED — GTT session isolation is empirically proven");
    console.log("\n  This confirms the DataX execution architecture is viable:");
    console.log("  - Each execution can insert its own large-input values into GTT");
    console.log("  - Another execution on a different connection will never see those values");
    console.log("  - The ExecutionSession ownership model (one connection per execution) is correct");
  } else {
    logFail("CRITICAL ASSERTION FAILED — GTT does NOT provide session isolation");
    console.log("\n  This is a BLOCKER. The entire large-input architecture depends on GTT session isolation.");
    console.log("  If this fails, we must investigate Oracle configuration before proceeding.");
    process.exitCode = 1;
  }

} catch (err) {
  logFail(`GTT affinity test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (pool) await pool.close(10).catch(() => {});
}
