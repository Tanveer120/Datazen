import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail } from "./config.js";

logHeader("06", "Query Stream — toQueryStream() over 500k rows with RSS sampling");

let conn: oracledb.Connection | undefined;
try {
  conn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const start = process.hrtime.bigint();
  const rssSamples: { time: number; rss: number; heap: number }[] = [];
  const sampleInterval = setInterval(() => {
    const mem = process.memoryUsage();
    rssSamples.push({
      time: Number(process.hrtime.bigint() - start) / 1_000_000,
      rss: mem.rss,
      heap: mem.heapUsed,
    });
  }, 1000);

  const sql = `SELECT ROWNUM AS R, OWNER, OBJECT_NAME, OBJECT_TYPE, CREATED
               FROM ALL_OBJECTS
               CROSS JOIN (SELECT ROWNUM FROM ALL_OBJECTS WHERE ROWNUM <= 5000)
               WHERE ROWNUM <= 500000`;

  const stream = conn.queryStream<{ R: number; OWNER: string; OBJECT_NAME: string; OBJECT_TYPE: string; CREATED: Date }>(sql);

  let totalRows = 0;
  for await (const _row of stream) {
    totalRows++;
  }

  clearInterval(sampleInterval);
  const elapsed = Number(process.hrtime.bigint() - start) / 1_000_000;

  // Final memory sample
  const finalMem = process.memoryUsage();
  rssSamples.push({
    time: elapsed,
    rss: finalMem.rss,
    heap: finalMem.heapUsed,
  });

  logResult("Total rows streamed", totalRows);
  logResult("Elapsed", `${elapsed.toFixed(1)}ms`);
  logResult("Rows/sec", `${Math.round(totalRows / (elapsed / 1000))}`);

  if (rssSamples.length > 0) {
    const peakRss = Math.max(...rssSamples.map(s => s.rss));
    const peakHeap = Math.max(...rssSamples.map(s => s.heap));
    logResult("Peak RSS", `${(peakRss / 1024 / 1024).toFixed(1)}MB`);
    logResult("Peak heap", `${(peakHeap / 1024 / 1024).toFixed(1)}MB`);
    logResult("RSS samples", rssSamples.length);

    // Show RSS over time
    console.log("\n  RSS over time:");
    for (const s of rssSamples) {
      const bar = "█".repeat(Math.round(s.rss / 1024 / 1024 / 10));
      console.log(`    ${String(Math.round(s.time)).padStart(6)}ms | ${(s.rss / 1024 / 1024).toFixed(1).padStart(6)}MB | ${bar}`);
    }
  }

  if (totalRows === 500000) {
    logSuccess("Query stream OK — 500k rows");
  } else {
    logFail(`Expected 500k rows, got ${totalRows}`);
    process.exitCode = 1;
  }

} catch (err) {
  logFail(`Query stream failed: ${(err as Error).message}`);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close();
}
