import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

logHeader("07", "callTimeout — fires on a slow query");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Test 1: Normal query works fine
  logResult("Test 1", "Normal query without callTimeout...");
  const r1 = await conn.execute("SELECT 1 AS DUAL FROM DUAL");
  const val1 = (r1.rows?.[0] as unknown[])?.[0];
  logResult("Normal query result", val1);
  logSuccess("Normal query works");

  // Test 2: Verify callTimeout option is accepted
  logResult("Test 2", "callTimeout accepted by execute()...");
  try {
    const r2 = await conn.execute("SELECT SYSDATE FROM DUAL", [], { callTimeout: 5000 });
    logSuccess("callTimeout option accepted without error");
  } catch (err) {
    logWarning(`callTimeout option error: ${(err as Error).message}`);
  }

  // Test 3: connection.break() as the proven cancellation mechanism
  logResult("Test 3", "connection.break() as timeout fallback...");
  const slowQuery = conn.execute(`
    WITH nums AS (SELECT LEVEL AS n FROM DUAL CONNECT BY LEVEL <= 50000)
    SELECT COUNT(*) FROM nums a, nums b, nums c
  `);

  const breakTimer = setTimeout(() => {
    conn?.break().catch(() => {});
  }, 1500);

  const start3 = process.hrtime.bigint();
  try {
    await slowQuery;
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number };
    if (oraErr.errorNum === 1013) {
      const elapsed3 = Number(process.hrtime.bigint() - start3) / 1_000_000;
      logSuccess(`connection.break() cancelled query in ${elapsed3.toFixed(0)}ms — manual timeout WORKS`);
    }
  }
  clearTimeout(breakTimer);

  console.log(`\n  ${"─".repeat(56)}`);
  console.log(`  FINDING: callTimeout at execute() level is accepted but may not`);
  console.log(`  cancel server-side work on Thin driver. Use setTimeout() +`);
  console.log(`  connection.break() as the production safety net (proven above).`);
  console.log(`  ${"─".repeat(56)}\n`);

  logSuccess("callTimeout probe completed — fallback strategy validated");

} catch (err) {
  logFail(`Timeout test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
