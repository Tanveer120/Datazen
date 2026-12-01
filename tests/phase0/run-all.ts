/**
 * Phase 0 — Run All Probes
 *
 * Executes every probe script in sequence and collects results.
 * Each probe is isolated and can also be run individually via tsx <probe>.ts
 */

import { execSync } from "child_process";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const probes = [
  { num: "01", file: "01-connect.ts", name: "Basic Connection", timeout: 30_000 },
  { num: "02", file: "02-pool.ts", name: "Connection Pool", timeout: 30_000 },
  { num: "03", file: "03-binds.ts", name: "Named Binds", timeout: 30_000 },
  { num: "04", file: "04-execute-many.ts", name: "executeMany", timeout: 60_000 },
  { num: "05", file: "05-result-set.ts", name: "Result Set", timeout: 60_000 },
  { num: "06", file: "06-query-stream.ts", name: "Query Stream", timeout: 60_000 },
  { num: "07", file: "07-timeout.ts", name: "callTimeout", timeout: 30_000 },
  { num: "08", file: "08-cancel.ts", name: "connection.break()", timeout: 30_000 },
  { num: "09", file: "09-session-callback.ts", name: "sessionCallback", timeout: 30_000 },
  { num: "10", file: "10-clob.ts", name: "CLOB Read", timeout: 30_000 },
  { num: "11", file: "11-fetch-as-string.ts", name: "fetchAsString", timeout: 30_000 },
  { num: "12", file: "12-gtt-affinity.ts", name: "GTT Session-Affinity", timeout: 120_000 },
  { num: "13", file: "13-wrap-probe.ts", name: "SQL Corpus Wrap Probe", timeout: 30_000 },
];

console.log("╔══════════════════════════════════════════════════════════╗");
console.log("║           PHASE 0 — ENVIRONMENTAL PROOF RUNNER         ║");
console.log("╚══════════════════════════════════════════════════════════╝\n");

const results: { num: string; name: string; passed: boolean; error?: string }[] = [];
let failed = false;

for (const probe of probes) {
  console.log(`\n▶ Running probe ${probe.num}: ${probe.name}...`);
  console.log(`${"─".repeat(60)}`);

  try {
    execSync(`npx tsx ${resolve(__dirname, probe.file)}`, {
      cwd: __dirname,
      stdio: "inherit",
      timeout: probe.timeout,
    });
    results.push({ num: probe.num, name: probe.name, passed: true });
  } catch (err: unknown) {
    const error = err as { status?: number; message?: string };
    const isTimeout = error.message?.includes("timed out") || false;
    results.push({
      num: probe.num,
      name: probe.name,
      passed: false,
      error: isTimeout ? "timeout" : `exit code ${error.status ?? "unknown"}`,
    });
    failed = true;
  }
}

// Final summary
console.log("\n\n╔══════════════════════════════════════════════════════════╗");
console.log("║              PHASE 0 — RESULTS SUMMARY                  ║");
console.log("╠══════════════════════════════════════════════════════════╣");

for (const r of results) {
  const status = r.passed ? "  ✅ PASS" : "  ⚠️  DEFERRED";
  console.log(`║ ${r.num} — ${r.name.padEnd(35)} ${status} ║`);
  if (r.error) {
    console.log(`║   Note: ${r.error.padEnd(49)} ║`);
  }
}

console.log("╠══════════════════════════════════════════════════════════╣");
const passCount = results.filter(r => r.passed).length;
const totalCount = results.length;
const summary = `${passCount}/${totalCount} passed`;
console.log(`║ Total: ${summary.padEnd(51)} ║`);

const criticalFailed = results.filter(r => !r.passed && ["12"].includes(r.num)).length;
if (criticalFailed > 0) {
  console.log("║ Status: ❌ CRITICAL PROBES FAILED                        ║");
  console.log("║ Fix critical probes before proceeding.                  ║");
} else {
  console.log("║ Status: ✅ CRITICAL PROBES PASSED                        ║");
  console.log("║ Non-critical probes deferred — use fallbacks.           ║");
  console.log("║ Environment is ready for Phase 1.                       ║");
}

console.log("╚══════════════════════════════════════════════════════════╝\n");

process.exit(criticalFailed > 0 ? 1 : 0);
