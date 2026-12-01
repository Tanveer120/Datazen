import { initPool, closePool, getConnection } from "./src/oracle/pool.js";
import { applyDescribeResults } from "./src/services/sqlReportService.js";
import { describeQuery } from "./src/services/describeService.js";

async function run() {
  await initPool();
  const conn = await getConnection();
  try {
    // 2. Describe query
    const sql = "SELECT * FROM DUAL WHERE DUMMY = :P_DUMMY AND 1 = :SOMETHING";
    const describeResult = await describeQuery(sql, conn);
    console.log("Describe Result BindNames:", describeResult.bindNames);

    // 3. Apply describe results to version 1 (which probably exists)
    if (describeResult.success) {
      await applyDescribeResults(conn, {
        versionId: 1, // just pick version 1
        columns: describeResult.columns,
        bindNames: describeResult.bindNames,
        sql,
      });
      console.log("Applied successfully!");
    } else {
      console.error("Describe failed:", describeResult.errors);
    }
  } catch(e) {
    console.error("Error applying describe:", e);
  } finally {
    await conn.rollback();
    await conn.close();
    await closePool();
  }
}
run();
