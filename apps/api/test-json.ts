import { initPool, closePool, getConnection } from "./src/oracle/pool.js";
import oracledb from "oracledb";

async function run() {
  await initPool();
  const conn = await getConnection();
  try {
    const res = await conn.execute(
      `SELECT JSON_MERGEPATCH('{"a": 1, "b": 2}', '{"b": null}') as res FROM DUAL`,
      [],
      { outFormat: oracledb.OUT_FORMAT_OBJECT }
    );
    console.log(res.rows);
  } finally {
    await conn.close();
    await closePool();
  }
}
run();
