import oracledb from "oracledb";
import { env } from "../config/env.js";

let pool: oracledb.Pool | null = null;

// initSession is called once per new physical connection after checkout.
// Using getConnection + explicit call keeps compatibility with thin-mode oracledb
// (the sessionCallback signature differs between thin/thick and driver versions).
async function initSession(conn: oracledb.Connection): Promise<void> {
  // Note: oracledb's parser does not detect bind placeholders inside
  // `ALTER SESSION SET TIME_ZONE`, so the (env-validated, non-user) value is
  // inlined as an escaped string literal.
  const timezone = env.APP_TIMEZONE.replace(/'/g, "''");
  await conn.execute(
    `BEGIN
       EXECUTE IMMEDIATE 'ALTER SESSION SET NLS_DATE_FORMAT = ''DD-MON-YYYY HH24:MI:SS''';
       EXECUTE IMMEDIATE 'ALTER SESSION SET NLS_TIMESTAMP_FORMAT = ''DD-MON-YYYY HH24:MI:SS.FF''';
       EXECUTE IMMEDIATE 'ALTER SESSION SET TIME_ZONE = ''${timezone}''';
     END;`
  );
}

export async function initPool(): Promise<oracledb.Pool> {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  oracledb.autoCommit = false;

  pool = await oracledb.createPool({
    user: env.ORACLE_USER,
    password: env.ORACLE_PASSWORD,
    connectString: `${env.ORACLE_HOST}:${env.ORACLE_PORT}/${env.ORACLE_SERVICE}`,
    poolMin: env.ORACLE_POOL_MIN,
    poolMax: env.ORACLE_POOL_MAX,
    poolIncrement: env.ORACLE_POOL_INCREMENT,
    poolTimeout: env.ORACLE_POOL_TIMEOUT,
    queueTimeout: env.ORACLE_QUEUE_TIMEOUT_MS,
    poolPingInterval: env.ORACLE_PING_INTERVAL,
    stmtCacheSize: env.ORACLE_STMT_CACHE_SIZE,
  });

  return pool;
}

export async function getConnection(): Promise<oracledb.Connection> {
  if (!pool) {
    throw new Error("Pool not initialized. Call initPool() first.");
  }
  const conn = await pool.getConnection();
  await initSession(conn);
  return conn;
}

export function getPool(): oracledb.Pool {
  if (!pool) {
    throw new Error("Pool not initialized. Call initPool() first.");
  }
  return pool;
}

export function getPoolStats() {
  if (!pool) return null;
  return {
    connectionsInUse: pool.connectionsInUse,
    connectionsAvailable: pool.connectionsAvailable,
  };
}

export async function closePool(graceSeconds = 10): Promise<void> {
  if (!pool) return;
  const graceMs = graceSeconds * 1000;
  await pool.close(graceMs);
  pool = null;
}
