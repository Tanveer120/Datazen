import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("01", "Basic Connection — SELECT 1 FROM DUAL");

const start = process.hrtime.bigint();

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const result = await conn.execute("SELECT 1 AS DUMMY FROM DUAL");
  const rows = result.rows ?? [];

  logResult("Query", "SELECT 1 FROM DUAL");
  logResult("Rows", rows.length);
  logResult("Raw result", JSON.stringify(rows[0]));
  logResult("Format", result.outFormat === oracledb.OUT_FORMAT_OBJECT ? "OBJECT" : "ARRAY");

  // Access by index (array) or by name (object)
  const val = Array.isArray(rows[0]) ? rows[0][0] : (rows[0] as Record<string, unknown>)?.DUMMY;
  logResult("Result", val);

  if (val === 1) {
    logSuccess("Connection OK");
  } else {
    logFail("Unexpected result");
  }

  // Check Thin vs Thick mode
  logResult("Driver mode", config.clientMode);
  logResult("Node oracledb version", oracledb.version);

} catch (err) {
  logFail(`Connection failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}

logResult("Elapsed", `${Number(process.hrtime.bigint() - start) / 1_000_000}ms`);
