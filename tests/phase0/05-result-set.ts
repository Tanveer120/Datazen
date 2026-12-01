import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("05", "Result Set — resultSet + getRows(200) over 100k rows");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const start = process.hrtime.bigint();

  const result = await conn.execute<{ R: number; OWNER: string; OBJECT_NAME: string }>(
    `SELECT ROWNUM AS R, OWNER, OBJECT_NAME
     FROM ALL_OBJECTS
     CROSS JOIN (SELECT ROWNUM FROM ALL_OBJECTS WHERE ROWNUM <= 100)
     WHERE ROWNUM <= 100000`,
    [],
    { resultSet: true }
  );

  const rs = result.resultSet;
  if (!rs) {
    logFail("No result set returned");
    process.exitCode = 1;
  } else {
    let totalRows = 0;
    let batchCount = 0;
    let firstRows: unknown[] = [];

    while (true) {
      const rows = await rs.getRows(200);
      if (rows.length === 0) break;

      totalRows += rows.length;
      batchCount++;

      if (firstRows.length === 0) {
        firstRows = rows.slice(0, 3);
      }
    }

    await rs.close();

    const elapsed = Number(process.hrtime.bigint() - start) / 1_000_000;

    logResult("Total rows fetched", totalRows);
    logResult("Batches (200 rows each)", batchCount);
    logResult("Elapsed", `${elapsed.toFixed(1)}ms`);
    logResult("Rows/sec", `${Math.round(totalRows / (elapsed / 1000))}`);
    logResult("First 3 rows", JSON.stringify(firstRows, null, 2));

    const mem = process.memoryUsage();
    logResult("RSS", `${(mem.rss / 1024 / 1024).toFixed(1)}MB`);
    logResult("Heap used", `${(mem.heapUsed / 1024 / 1024).toFixed(1)}MB`);

    if (totalRows > 0) {
      logSuccess("Result set OK");
    } else {
      logFail("No rows fetched");
      process.exitCode = 1;
    }
  }

} catch (err) {
  logFail(`Result set failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
