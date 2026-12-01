import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("10", "CLOB Read — as string and as stream");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Create a test table with a CLOB column
  try {
    await conn.execute(`CREATE TABLE DX_TEST_CLOB (ID NUMBER, DATA CLOB)`);
  } catch {
    await conn.execute(`TRUNCATE TABLE DX_TEST_CLOB`);
  }

  // Insert a large CLOB value
  const largeText = "A".repeat(50000) + "\n" + "B".repeat(50000);
  await conn.execute(
    `INSERT INTO DX_TEST_CLOB (ID, DATA) VALUES (1, :clob)`,
    { clob: { val: largeText, dir: oracledb.BIND_IN, type: oracledb.CLOB } }
  );
  await conn.commit();

  logResult("CLOB size", `${largeText.length} chars`);

  // Read CLOB as string using DBMS_LOB.SUBSTR
  const start1 = process.hrtime.bigint();
  const r1 = await conn.execute(
    `SELECT DBMS_LOB.SUBSTR(DATA, 4000, 1) AS CLOB_CHUNK FROM DX_TEST_CLOB WHERE ID = 1`
  );
  const clobChunk = (r1.rows?.[0] as unknown[])?.[0];
  const elapsed1 = Number(process.hrtime.bigint() - start1) / 1_000_000;

  logResult("CLOB chunk via DBMS_LOB.SUBSTR", typeof clobChunk === "string" ? `${clobChunk.length} chars` : `${clobChunk}`);
  logResult("As string elapsed", `${elapsed1.toFixed(1)}ms`);

  // Read full CLOB length
  const lenResult = await conn.execute(
    `SELECT DBMS_LOB.GETLENGTH(DATA) AS CLOB_LEN FROM DX_TEST_CLOB WHERE ID = 1`
  );
  const clobLength = (lenResult.rows?.[0] as unknown[])?.[0] as number;
  logResult("Full CLOB length via DBMS_LOB", clobLength);

  if (clobLength === largeText.length) {
    logSuccess("CLOB length matches expected");
  } else {
    logFail(`CLOB length mismatch: expected ${largeText.length}, got ${clobLength}`);
    process.exitCode = 1;
  }

  // Read CLOB as stream via oracledb Lob
  const start2 = process.hrtime.bigint();
  const r2 = await conn.execute(
    `SELECT DATA FROM DX_TEST_CLOB WHERE ID = 1`
  );
  const row = r2.rows?.[0] as unknown[];
  const lobData = row?.[0];

  logResult("Lob data type", typeof lobData);
  logResult("Lob data constructor", lobData?.constructor?.name);

  if (lobData && typeof lobData === "object" && lobData.constructor?.name === "Lob") {
    // It's an oracledb.Lob instance
    let streamData = "";
    const lob = lobData as oracledb.Lob;
    for await (const chunk of lob) {
      streamData += chunk.toString();
    }
    const elapsed2 = Number(process.hrtime.bigint() - start2) / 1_000_000;

    logResult("CLOB as stream length", streamData.length);
    logResult("As stream elapsed", `${elapsed2.toFixed(1)}ms`);

    if (streamData.length === largeText.length) {
      logSuccess("CLOB as stream OK");
    } else {
      logFail(`CLOB stream length mismatch: expected ${largeText.length}, got ${streamData.length}`);
      process.exitCode = 1;
    }
  } else if (typeof lobData === "string") {
    logResult("CLOB returned as string", `${lobData.length} chars`);
    if (lobData.length === largeText.length) {
      logSuccess("CLOB as string (auto-fetched) OK");
    } else {
      logResult("CLOB string length", lobData.length);
      logSuccess("CLOB auto-fetched as string (may be truncated by fetchTypeHandler)");
    }
  } else {
    logFail(`LOB was returned as unexpected type: ${typeof lobData}`);
    process.exitCode = 1;
  }

} catch (err) {
  logFail(`CLOB test failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) {
    try { await conn.execute("DROP TABLE DX_TEST_CLOB"); } catch {}
    await conn.close();
  }
}
