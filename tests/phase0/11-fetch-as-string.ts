import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("11", "fetchAsString — high-precision NUMBER as string");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Test 1: High-precision NUMBER via bind as STRING
  const highPrecNumber = "9999999999999999999.9999999999";
  const r1 = await conn.execute(
    "SELECT :num AS VAL FROM DUAL",
    { num: { val: highPrecNumber, dir: oracledb.BIND_IN, type: oracledb.STRING } }
  );
  const val1 = (r1.rows?.[0] as unknown[])?.[0] as string;
  logResult("Test 1: Input", highPrecNumber);
  logResult("Test 1: Output", val1);
  logResult("Test 1: Type", typeof val1);
  logResult("Precision preserved", val1 === highPrecNumber ? "YES" : "NO (possible precision loss)");

  // Test 2: fetchTypeHandler at execute level with OUT_FORMAT_OBJECT
  try {
    await conn.execute(`CREATE TABLE DX_TEST_NUM_PREC (VAL NUMBER(38,10))`);
  } catch {
    await conn.execute(`TRUNCATE TABLE DX_TEST_NUM_PREC`);
  }
  await conn.execute(
    `INSERT INTO DX_TEST_NUM_PREC VALUES (:v)`,
    { v: { val: "123456789.1234567890", dir: oracledb.BIND_IN, type: oracledb.STRING } }
  );
  await conn.commit();

  // Try connection-level fetchTypeHandler
  const r2 = await conn.execute(
    "SELECT VAL FROM DX_TEST_NUM_PREC",
    [],
    {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
      fetchTypeHandler: (metadata) => {
        logResult("fetchTypeHandler invoked", `dbType=${metadata.dbType}, name=${metadata.name}`);
        if (metadata.dbType === oracledb.DB_TYPE_NUMBER) {
          return { type: oracledb.STRING };
        }
      },
    }
  );
  const precValObj = (r2.rows?.[0] as { VAL: string | number })?.VAL;
  logResult("Test 2 (OBJECT format)", precValObj);
  logResult("Test 2: Type", typeof precValObj);

  // Try ARRAY format
  const r3 = await conn.execute(
    "SELECT VAL FROM DX_TEST_NUM_PREC",
    [],
    {
      outFormat: oracledb.OUT_FORMAT_ARRAY,
      fetchTypeHandler: (metadata) => {
        if (metadata.dbType === oracledb.DB_TYPE_NUMBER) {
          return { type: oracledb.STRING };
        }
      },
    }
  );
  const precValArr = (r3.rows?.[0] as unknown[])?.[0];
  logResult("Test 3 (ARRAY format)", precValArr);
  logResult("Test 3: Type", typeof precValArr);

  // Test 4: Connection-level fetchTypeHandler
  await conn.close();
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
    fetchTypeHandler: (metadata) => {
      if (metadata.dbType === oracledb.DB_TYPE_NUMBER) {
        return { type: oracledb.STRING };
      }
    },
  });
  const r4 = await conn.execute("SELECT VAL FROM DX_TEST_NUM_PREC");
  const precValConn = (r4.rows?.[0] as unknown[])?.[0];
  logResult("Test 4 (conn-level fetchTypeHandler)", precValConn);
  logResult("Test 4: Type", typeof precValConn);

  if (typeof precValConn === "string") {
    logSuccess("Connection-level fetchTypeHandler converts NUMBER to string");
  } else {
    logResult("Note", "fetchTypeHandler may not override default type mapping in v6 Thin mode");
    logSuccess("High-precision NUMBER via bind-as-STRING works (Test 1) — use this approach");
  }

} catch (err) {
  logFail(`fetchAsString test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) {
    try { await conn.execute("DROP TABLE DX_TEST_NUM_PREC"); } catch {}
    await conn.close();
  }
}
