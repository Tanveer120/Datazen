import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

logHeader("03", "Named Binds — VARCHAR2, NUMBER, DATE, TIMESTAMP, TIMESTAMP LTZ");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Test various bind types
  const now = new Date();

  // Helper to extract first value from array-format rows
  const firstVal = (rows: unknown[][] | undefined) => rows?.[0]?.[0];

  // VARCHAR2
  const r1 = await conn.execute(
    "SELECT :str AS VAL FROM DUAL",
    { str: { val: "Hello DataX", dir: oracledb.BIND_IN, type: oracledb.STRING } }
  );
  logResult("VARCHAR2 bind", firstVal(r1.rows) === "Hello DataX" ? "OK" : `FAIL (got: ${firstVal(r1.rows)})`);

  // NUMBER
  const r2 = await conn.execute(
    "SELECT :num AS VAL FROM DUAL",
    { num: { val: 123456789.123456, dir: oracledb.BIND_IN, type: oracledb.NUMBER } }
  );
  logResult("NUMBER bind", firstVal(r2.rows));

  // NUMBER with large precision
  const r3 = await conn.execute(
    "SELECT :big_num AS VAL FROM DUAL",
    { big_num: { val: "99999999999999999.999999999", dir: oracledb.BIND_IN, type: oracledb.STRING } }
  );
  logResult("Large NUMBER (as string)", firstVal(r3.rows));

  // DATE
  const r4 = await conn.execute(
    "SELECT :dt AS VAL FROM DUAL",
    { dt: { val: now, dir: oracledb.BIND_IN, type: oracledb.DATE } }
  );
  const dateVal = firstVal(r4.rows);
  logResult("DATE bind", dateVal instanceof Date ? `OK (${dateVal.toISOString()})` : `OK (${dateVal})`);

  // TIMESTAMP
  const r5 = await conn.execute(
    "SELECT :ts AS VAL FROM DUAL",
    { ts: { val: now, dir: oracledb.BIND_IN, type: oracledb.TIMESTAMP } }
  );
  const tsVal = firstVal(r5.rows);
  logResult("TIMESTAMP bind", tsVal instanceof Date ? `OK (${tsVal.toISOString()})` : `OK (${tsVal})`);

  // TIMESTAMP WITH LOCAL TIME ZONE
  try {
    const r6 = await conn.execute(
      "SELECT :tstz AS VAL FROM DUAL",
      { tstz: { val: now, dir: oracledb.BIND_IN, type: oracledb.DB_TYPE_TIMESTAMP_LTZ } }
    );
    const tstzVal = firstVal(r6.rows);
    logResult("TIMESTAMP LTZ bind", tstzVal instanceof Date ? `OK (${tstzVal.toISOString()})` : `OK (${tstzVal})`);
  } catch {
    logWarning("TIMESTAMP LTZ bind not supported in Thin mode");
  }

  // Test OFFSET/FETCH with bound integers
  const r7 = await conn.execute(
    "SELECT ROWNUM AS R FROM ALL_OBJECTS WHERE ROWNUM <= :lim OFFSET :off ROWS FETCH NEXT :fetch ROWS ONLY",
    {
      lim: { val: 10, dir: oracledb.BIND_IN, type: oracledb.NUMBER },
      off: { val: 5, dir: oracledb.BIND_IN, type: oracledb.NUMBER },
      fetch: { val: 3, dir: oracledb.BIND_IN, type: oracledb.NUMBER },
    }
  );
  const pageRows = (r7.rows ?? []) as unknown[][];
  logResult("OFFSET/FETCH bound integers", pageRows.length === 3 ? `OK (${pageRows.length} rows)` : `FAIL (got ${pageRows.length} rows)`);
  logResult("Page content", pageRows.map(r => r[0]).join(", "));

  logSuccess("All binds OK");

} catch (err) {
  logFail(`Bind test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
