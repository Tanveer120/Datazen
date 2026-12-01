import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("02", "Connection Pool — createPool / borrow / return / stats");

const start = process.hrtime.bigint();

let pool: oracledb.Pool | undefined;
try {
  pool = await oracledb.createPool({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
    poolMin: 2,
    poolMax: 10,
    poolIncrement: 1,
    poolTimeout: 120,
    queueTimeout: 15000,
    pingInterval: 60,
    stmtCacheSize: 40,
  });

  logResult("Pool connectionsOpen", pool.connectionsOpen);
  logResult("Pool connectionsInUse", pool.connectionsInUse);

  // Borrow and return 20 connections
  const borrows = 20;
  const borrowStart = process.hrtime.bigint();

  for (let i = 0; i < borrows; i++) {
    const conn = await pool.getConnection();
    await conn.execute("SELECT 1 FROM DUAL");
    await conn.close();
  }

  const borrowElapsed = Number(process.hrtime.bigint() - borrowStart) / 1_000_000;
  logResult(`Borrow/return ${borrows}x`, `${borrowElapsed.toFixed(1)}ms (${(borrowElapsed / borrows).toFixed(1)}ms avg)`);

  // Print pool stats
  logResult("Pool connectionsOpen", pool.connectionsOpen);
  logResult("Pool connectionsInUse", pool.connectionsInUse);

  logSuccess("Pool OK");
} catch (err) {
  logFail(`Pool failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (pool) {
    await pool.close(10);
    logResult("Pool closed", "drain timeout 10s");
  }
}

logResult("Total elapsed", `${Number(process.hrtime.bigint() - start) / 1_000_000}ms`);
