import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("04", "executeMany — 50,000 Rows with BindDefs");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Create a temporary test table
  try {
    await conn.execute(`CREATE TABLE DX_TEST_EXECUTE_MANY (
      ID NUMBER,
      NAME VARCHAR2(100),
      AMOUNT NUMBER(15,2),
      CREATED_DATE DATE
    )`);
  } catch {
    // Table might already exist
    await conn.execute(`TRUNCATE TABLE DX_TEST_EXECUTE_MANY`);
  }

  const ROW_COUNT = 50_000;
  const ROWS_PER_BATCH = 5_000;
  const totalBatches = Math.ceil(ROW_COUNT / ROWS_PER_BATCH);

  const binds: {
    id: number[];
    name: string[];
    amount: number[];
    createdDate: Date[];
  } = {
    id: [],
    name: [],
    amount: [],
    createdDate: [],
  };

  // Prepare all rows in memory
  const now = new Date();
  for (let i = 0; i < ROW_COUNT; i++) {
    binds.id.push(i + 1);
    binds.name.push(`Customer_${String(i + 1).padStart(6, "0")}`);
    binds.amount.push(Math.round(Math.random() * 100000 * 100) / 100);
    binds.createdDate.push(new Date(now.getTime() - Math.random() * 365 * 24 * 60 * 60 * 1000));
  }

  const bindDefs: oracledb.BindDefinition[] = [
    { name: "id", type: oracledb.NUMBER },
    { name: "name", type: oracledb.STRING, maxSize: 100 },
    { name: "amount", type: oracledb.NUMBER },
    { name: "createdDate", type: oracledb.DATE },
  ];

  const insertSql = `INSERT INTO DX_TEST_EXECUTE_MANY (ID, NAME, AMOUNT, CREATED_DATE) VALUES (:1, :2, :3, :4)`;

  logResult("Total rows", ROW_COUNT);
  logResult("Batch size", ROWS_PER_BATCH);
  logResult("Batches", totalBatches);

  const start = process.hrtime.bigint();

  // Insert in batches
  for (let b = 0; b < totalBatches; b++) {
    const offset = b * ROWS_PER_BATCH;
    const batchSize = Math.min(ROWS_PER_BATCH, ROW_COUNT - offset);

    const batchBinds: unknown[][] = [];
    for (let i = 0; i < batchSize; i++) {
      batchBinds.push([
        binds.id[offset + i],
        binds.name[offset + i],
        binds.amount[offset + i],
        binds.createdDate[offset + i],
      ]);
    }

    await conn.executeMany(
      insertSql,
      batchBinds,
      {
        bindDefs: [
          { type: oracledb.NUMBER },
          { type: oracledb.STRING, maxSize: 100 },
          { type: oracledb.NUMBER },
          { type: oracledb.DATE },
        ],
      }
    );
  }

  const elapsed = Number(process.hrtime.bigint() - start) / 1_000_000;

  // Verify count
  const countResult = await conn.execute("SELECT COUNT(*) AS CNT FROM DX_TEST_EXECUTE_MANY");
  const actualCount = (countResult.rows?.[0] as unknown[])?.[0] as number;

  logResult("Inserted rows", actualCount);
  logResult("Elapsed", `${elapsed.toFixed(1)}ms`);
  logResult("Rows/sec", `${Math.round(ROW_COUNT / (elapsed / 1000))}`);

  // Sample a row
  const sample = await conn.execute(
    "SELECT ID, NAME, AMOUNT FROM DX_TEST_EXECUTE_MANY WHERE ID = 1"
  );
  logResult("Sample row", JSON.stringify(sample.rows?.[0]));

  if (actualCount === ROW_COUNT) {
    logSuccess("executeMany OK");
  } else {
    logFail(`Expected ${ROW_COUNT} rows, got ${actualCount}`);
    process.exitCode = 1;
  }

} catch (err) {
  logFail(`executeMany failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) {
    try { await conn.execute("DROP TABLE DX_TEST_EXECUTE_MANY"); } catch {}
    await conn.close();
  }
}
