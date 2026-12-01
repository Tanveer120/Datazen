import { readFileSync, readdirSync } from "node:fs";
import { join, basename } from "node:path";
import { createHash } from "node:crypto";
import oracledb from "oracledb";

interface MigrationFile {
  filename: string;
  version: number;
  checksum: string;
  sql: string;
}

interface AppliedMigration {
  VERSION: number;
  FILENAME: string;
  CHECKSUM_SHA256: string;
  DURATION_MS: number;
}

const MIGRATIONS_DIR = join(import.meta.dirname ?? ".", "migrations");
const SEEDS_DIR = join(import.meta.dirname ?? ".", "seeds");

function parseMigrationFilename(filename: string): number | null {
  const match = filename.match(/^V(\d+)__/);
  return match ? parseInt(match[1], 10) : null;
}

function parseSeedFilename(filename: string): number | null {
  const match = filename.match(/^S(\d+)__/);
  return match ? parseInt(match[1], 10) + 100000 : null;
}

function computeChecksum(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function isPlSqlStart(trimmed: string): boolean {
  const upper = trimmed.toUpperCase();
  return (
    upper.startsWith("BEGIN") ||
    upper.startsWith("DECLARE") ||
    upper.startsWith("CREATE") && (upper.includes("TRIGGER") || upper.includes("FUNCTION") || upper.includes("PROCEDURE") || upper.includes("PACKAGE"))
  );
}

function countBeginEnd(s: string): number {
  let depth = 0;
  let inStr = false;
  let strCh = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (ch === strCh && s[i + 1] !== strCh) inStr = false;
      else if (ch === strCh && s[i + 1] === strCh) i++;
      continue;
    }
    if (ch === "'" || ch === '"') { inStr = true; strCh = ch; continue; }
    const rest = s.slice(i).toUpperCase();
    if (rest.startsWith("BEGIN")) {
      const before = i > 0 ? s[i - 1] : " ";
      const after = s[i + 5] ?? " ";
      if (/[\s(]/.test(before) && /[\s();\n]/.test(after)) { depth++; i += 4; continue; }
    }
    if (rest.startsWith("END")) {
      const before = i > 0 ? s[i - 1] : " ";
      const after = s[i + 3] ?? " ";
      if (/[\s();]/.test(before) && /[\s();\n]/.test(after)) { depth--; i += 2; continue; }
    }
  }
  return depth;
}

function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inString = false;
  let stringChar = "";
  let inLineComment = false;
  let inBlockComment = false;
  let plSqlDepth = 0;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }
    if (inString) {
      current += ch;
      if (ch === stringChar && next !== stringChar) {
        inString = false;
      } else if (ch === stringChar && next === stringChar) {
        current += next;
        i++;
      }
      continue;
    }

    if (ch === "-" && next === "-") {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === "/" && next !== "*" && plSqlDepth === 0) {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push(trimmed);
        current = "";
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      inString = true;
      stringChar = ch;
      current += ch;
      continue;
    }

    if (ch === ";") {
      const trimmed = current.trim();
      if (trimmed.length === 0) { current = ""; continue; }

      if (plSqlDepth > 0) {
        const afterSemicolon = sql.slice(i + 1).trimStart();
        const upperTrimmed = trimmed.toUpperCase();
        const looksLikeEnd = upperTrimmed.endsWith("END") || /END\s+\w+\s*$/.test(upperTrimmed);
        if (looksLikeEnd) {
          plSqlDepth--;
          if (plSqlDepth <= 0) {
            plSqlDepth = 0;
            statements.push(trimmed + ";");
            current = "";
            continue;
          }
        }
        current += ch;
        continue;
      }

      if (isPlSqlStart(trimmed)) {
        plSqlDepth = countBeginEnd(trimmed);
        if (plSqlDepth > 0) {
          current += ch;
          continue;
        }
      }

      statements.push(trimmed);
      current = "";
      continue;
    }

    current += ch;
  }

  const remaining = current.trim();
  if (remaining.length > 0) {
    statements.push(remaining);
  }

  return statements;
}

function loadMigrations(): MigrationFile[] {
  let files: string[];
  try {
    files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql"));
  } catch {
    return [];
  }

  return files
    .map((filename) => {
      const version = parseMigrationFilename(filename);
      if (version === null) return null;
      const sql = readFileSync(join(MIGRATIONS_DIR, filename), "utf-8");
      const checksum = computeChecksum(sql);
      return { filename, version, checksum, sql };
    })
    .filter((m): m is MigrationFile => m !== null)
    .sort((a, b) => a.version - b.version);
}

function loadSeeds(): MigrationFile[] {
  let files: string[];
  try {
    files = readdirSync(SEEDS_DIR).filter((f) => f.endsWith(".sql"));
  } catch {
    return [];
  }

  return files
    .map((filename) => {
      const version = parseSeedFilename(filename);
      if (version === null) return null;
      const sql = readFileSync(join(SEEDS_DIR, filename), "utf-8");
      const checksum = computeChecksum(sql);
      return { filename, version, checksum, sql };
    })
    .filter((m): m is MigrationFile => m !== null)
    .sort((a, b) => a.version - b.version);
}

async function ensureMigrationsTable(conn: oracledb.Connection): Promise<void> {
  await conn.execute(`
    BEGIN
      EXECUTE IMMEDIATE '
        CREATE TABLE SCHEMA_MIGRATIONS (
          VERSION       NUMBER        NOT NULL,
          FILENAME      VARCHAR2(255) NOT NULL,
          CHECKSUM_SHA256 VARCHAR2(64) NOT NULL,
          APPLIED_AT    TIMESTAMP     DEFAULT SYSTIMESTAMP NOT NULL,
          APPLIED_BY    VARCHAR2(128),
          DURATION_MS   NUMBER        NOT NULL
        )';
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLCODE != -955 THEN RAISE; END IF;
    END;
  `);

  await conn.execute(`
    BEGIN
      EXECUTE IMMEDIATE '
        CREATE TABLE SCHEMA_MIGRATIONS_LOCK (
          LOCK_ID   CHAR(1) DEFAULT ''X'' NOT NULL,
          LOCKED_AT TIMESTAMP DEFAULT SYSTIMESTAMP,
          CONSTRAINT PK_MIGRATIONS_LOCK PRIMARY KEY (LOCK_ID)
        )';
    EXCEPTION
      WHEN OTHERS THEN
        IF SQLCODE != -955 THEN RAISE; END IF;
    END;
  `);
}

async function acquireLock(conn: oracledb.Connection): Promise<boolean> {
  try {
    await conn.execute(
      `INSERT INTO SCHEMA_MIGRATIONS_LOCK (LOCK_ID, LOCKED_AT) VALUES ('X', SYSTIMESTAMP)`
    );
    await conn.commit();
    return true;
  } catch {
    return false;
  }
}

async function releaseLock(conn: oracledb.Connection): Promise<void> {
  try {
    await conn.execute(`DELETE FROM SCHEMA_MIGRATIONS_LOCK WHERE LOCK_ID = 'X'`);
    await conn.commit();
  } catch {
    // ignore
  }
}

async function getAppliedMigrations(
  conn: oracledb.Connection
): Promise<Map<number, AppliedMigration>> {
  const result = await conn.execute(
    `SELECT VERSION, FILENAME, CHECKSUM_SHA256, DURATION_MS FROM SCHEMA_MIGRATIONS ORDER BY VERSION`
  );
  const map = new Map<number, AppliedMigration>();
  for (const row of result.rows ?? []) {
    const r = row as Record<string, unknown>;
    map.set(r.VERSION as number, {
      VERSION: r.VERSION as number,
      FILENAME: r.FILENAME as string,
      CHECKSUM_SHA256: r.CHECKSUM_SHA256 as string,
      DURATION_MS: r.DURATION_MS as number,
    });
  }
  return map;
}

export async function migrate(conn?: oracledb.Connection): Promise<{
  applied: string[];
  skipped: number;
  failed: string | null;
}> {
  const shouldRelease = !conn;
  if (!conn) {
    conn = await oracledb.getConnection();
  }

  const result = { applied: [] as string[], skipped: 0, failed: null as string | null };

  try {
    await ensureMigrationsTable(conn);

    if (!(await acquireLock(conn))) {
      result.failed = "Another migration is running (lock held)";
      return result;
    }

    const applied = await getAppliedMigrations(conn);
    const migrations = loadMigrations();

    for (const migration of migrations) {
      const existing = applied.get(migration.version);
      if (existing) {
        if (existing.CHECKSUM_SHA256 !== migration.checksum) {
          result.failed = `Checksum mismatch for ${migration.filename}: applied ${existing.CHECKSUM_SHA256.slice(0, 8)}... but current is ${migration.checksum.slice(0, 8)}...`;
          return result;
        }
        result.skipped++;
        continue;
      }

      const start = Date.now();
      const statements = splitStatements(migration.sql);

      for (const [idx, stmt] of statements.entries()) {
        try {
          await conn.execute(stmt);
        } catch (err: any) {
          console.error(`Statement #${idx + 1} failed in ${migration.filename}:`);
          console.error(`SQL: ${stmt.slice(0, 200)}`);
          throw err;
        }
      }

      const duration = Date.now() - start;

      await conn.execute(
        `INSERT INTO SCHEMA_MIGRATIONS (VERSION, FILENAME, CHECKSUM_SHA256, APPLIED_BY, DURATION_MS)
         VALUES (:1, :2, :3, :4, :5)`,
        [migration.version, migration.filename, migration.checksum, process.env.ORACLE_USER ?? "RPTAPP", duration]
      );
      await conn.commit();

      result.applied.push(migration.filename);
    }

    // Run seeds
    const seeds = loadSeeds();
    for (const seed of seeds) {
      const existing = applied.get(seed.version);
      if (existing) continue;

      const statements = splitStatements(seed.sql);
      for (const stmt of statements) {
        await conn.execute(stmt);
      }

      const duration = 0;
      await conn.execute(
        `INSERT INTO SCHEMA_MIGRATIONS (VERSION, FILENAME, CHECKSUM_SHA256, APPLIED_BY, DURATION_MS)
         VALUES (:1, :2, :3, :4, :5)`,
        [seed.version, seed.filename, seed.checksum, process.env.ORACLE_USER ?? "RPTAPP", duration]
      );
      await conn.commit();

      result.applied.push(seed.filename);
    }
  } finally {
    await releaseLock(conn);
    if (shouldRelease) await conn.close();
  }

  return result;
}

export async function migrateStatus(conn?: oracledb.Connection): Promise<void> {
  const shouldRelease = !conn;
  if (!conn) {
    conn = await oracledb.getConnection();
  }

  try {
    await ensureMigrationsTable(conn);
    const applied = await getAppliedMigrations(conn);
    const migrations = loadMigrations();

    console.log("\nMigration Status:");
    console.log("─".repeat(60));

    for (const m of migrations) {
      const a = applied.get(m.version);
      if (a) {
        console.log(`  ✅ ${m.filename} (applied ${a.DURATION_MS}ms)`);
      } else {
        console.log(`  ⏳ ${m.filename} (pending)`);
      }
    }

    console.log("─".repeat(60));
    console.log(
      `  Applied: ${applied.size}, Pending: ${migrations.length - applied.size}\n`
    );
  } finally {
    if (shouldRelease) await conn.close();
  }
}

if (process.argv[1] === import.meta.filename) {
  import("../apps/api/src/config/env.js").then(async (envModule) => {
    const env = envModule.env;
    const { initPool } = await import("../apps/api/src/oracle/pool.js");
    await initPool();

    if (process.argv.includes("--status")) {
      await migrateStatus();
    } else {
      const result = await migrate();
      if (result.failed) {
        console.error(`\n❌ Migration failed: ${result.failed}`);
        process.exit(1);
      }
      console.log(
        `\n✅ Migrations complete. Applied: ${result.applied.length}, Skipped: ${result.skipped}`
      );
    }

    process.exit(0);
  });
}
