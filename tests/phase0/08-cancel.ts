import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("08", "connection.break() — cancels a long SELECT");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const start = process.hrtime.bigint();

  // Start a long-running query
  const queryPromise = conn.execute(
    `SELECT 1 AS DUMMY
     FROM ALL_OBJECTS a, ALL_OBJECTS b, ALL_OBJECTS c
     WHERE ROWNUM <= 100000000`
  );

  // Wait 2 seconds then cancel
  await new Promise(resolve => setTimeout(resolve, 2000));
  await conn.break();

  try {
    await queryPromise;
    logFail("Query completed — break() did not cancel it");
    process.exitCode = 1;
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    const elapsed = Number(process.hrtime.bigint() - start) / 1_000_000;

    logResult("Expected ORA code", "01013 (user requested cancel)");
    logResult("Actual ORA code", oraErr.errorNum);
    logResult("Elapsed", `${elapsed.toFixed(0)}ms`);

    if (oraErr.errorNum === 1013) {
      logSuccess("connection.break() correctly produced ORA-01013");
    } else {
      logFail(`Unexpected error: ${oraErr.message}`);
      process.exitCode = 1;
    }
  }

} catch (err) {
  logFail(`Cancel test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
