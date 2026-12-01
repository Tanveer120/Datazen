import { config as dotenvConfig } from "dotenv";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenvConfig({ path: resolve(__dirname, ".env") });

function required(name: string): string {
  const val = process.env[name];
  if (!val) throw new Error(`Missing required env var: ${name}`);
  return val;
}

function optional(name: string, fallback: string): string {
  return process.env[name] || fallback;
}

export const config = {
  host: required("ORACLE_TEST_HOST"),
  port: Number(optional("ORACLE_TEST_PORT", "1521")),
  service: required("ORACLE_TEST_SERVICE"),
  user: required("ORACLE_TEST_USER"),
  password: required("ORACLE_TEST_PASSWORD"),
  clientMode: optional("ORACLE_CLIENT_MODE", "thin"),
  clientLibDir: process.env.ORACLE_CLIENT_LIB_DIR,
};

export function logHeader(num: string, title: string): void {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`  ${num} — ${title}`);
  console.log(`${"=".repeat(60)}`);
}

export function logResult(label: string, value: unknown): void {
  console.log(`  ${label}: ${value}`);
}

export function logSuccess(msg: string): void {
  console.log(`  ✅ ${msg}`);
}

export function logFail(msg: string): void {
  console.log(`  ❌ ${msg}`);
}

export function logWarning(msg: string): void {
  console.log(`  ⚠️  ${msg}`);
}

export function elapsedMs(start: bigint): number {
  return Number(process.hrtime.bigint() - start) / 1_000_000;
}
