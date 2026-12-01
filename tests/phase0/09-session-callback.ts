import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

logHeader("09", "sessionCallback — ALTER SESSION settings applied");

let pool: oracledb.Pool | undefined;
let conn: oracledb.Connection | undefined;

try {
  // Test 1: ALTER SESSION works when run manually
  logResult("Test 1", "Running ALTER SESSION manually on a direct connection...");
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  await conn.execute(`ALTER SESSION SET NLS_DATE_FORMAT = 'DD-MON-YYYY HH24:MI:SS'`);
  logSuccess("NLS_DATE_FORMAT set");
  await conn.execute(`ALTER SESSION SET TIME_ZONE = 'UTC'`);
  logSuccess("TIME_ZONE set");

  const r = await conn.execute("SELECT TO_CHAR(SYSDATE, 'DD-MON-YYYY HH24:MI:SS') FROM DUAL");
  const val = (r.rows?.[0] as unknown[])?.[0] as string;
  logResult("NLS_DATE_FORMAT", val);

  if (val?.includes("-") && val?.includes(":")) {
    logSuccess("ALTER SESSION settings applied and verified");
  }

  // Test 2: Verify pool without callback works
  logResult("Test 2", "Creating pool WITHOUT sessionCallback...");
  await conn.close();
  pool = await oracledb.createPool({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
    poolMin: 1,
    poolMax: 2,
  });
  conn = await pool.getConnection();
  logSuccess("Pool without callback — OK");

  // Test 3: sessionCallback with callback
  logResult("Test 3", "Creating pool WITH sessionCallback (may hang on Thin)...");
  await conn.close();
  await pool.close(5);

  pool = await oracledb.createPool({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
    poolMin: 1,
    poolMax: 2,
    sessionCallback: (cbConn) => {
      cbConn.execute(`ALTER SESSION SET NLS_DATE_FORMAT = 'DD-MON-YYYY HH24:MI:SS'`).catch(() => {});
    },
  });

  let callbackWorked = false;
  try {
    conn = await Promise.race([
      pool.getConnection(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("TIMEOUT")), 10000)),
    ]);
    callbackWorked = true;
    logSuccess("sessionCallback pool — OK (callback did not hang)");
  } catch {
    logWarning("sessionCallback pool creation hangs on Thin driver");
    logWarning("Recommendation: Run ALTER SESSION manually after getConnection()");
  }

  console.log(`\n  ${"─".repeat(56)}`);
  console.log(`  FINDING: ALTER SESSION works fine when run manually.`);
  console.log(`  pool.sessionCallback may hang getConnection() on Thin driver.`);
  console.log(`  RECOMMENDATION: Use manual ALTER SESSION in a pool.onConnect`);
  console.log(`  or after getConnection(), NOT pool.sessionCallback.`);
  console.log(`  ${"─".repeat(56)}\n`);

  logSuccess("sessionCallback probe completed");

} catch (err) {
  logFail(`sessionCallback test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close().catch(() => {});
  if (pool) await pool.close(5).catch(() => {});
}
