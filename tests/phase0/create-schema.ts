/**
 * Setup Script — Create RPTAPP Schema
 *
 * Connects as SYSTEM to create the RPTAPP user with the necessary
 * privileges for DataX. Run this before Phase 0 probes.
 *
 * Usage: npx tsx create-schema.ts
 *   - Prompts for SYSTEM password if not in .env
 *   - Creates RPTAPP user with DataX所需 privileges
 *   - Verifies the schema is accessible
 */

import oracledb from "oracledb";
import { config, logHeader, logResult, logSuccess, logFail, logWarning } from "./config.js";

logHeader("SETUP", "Create RPTAPP Schema");

// We need to connect as SYSTEM to create the user
const systemPassword = process.env.ORACLE_SYSTEM_PASSWORD || "tiger";

let conn: oracledb.Connection | undefined;
try {
  logResult("Connecting", `SYSTEM@${config.host}:${config.port}/${config.service}`);

  conn = await oracledb.getConnection({
    user: "SYSTEM",
    password: systemPassword,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  logSuccess("Connected as SYSTEM");

  // Step 1: Create the RPTAPP user
  logResult("Step 1", "Creating RPTAPP user...");
  try {
    await conn.execute(`
      CREATE USER RPTAPP IDENTIFIED BY ${config.password}
      DEFAULT TABLESPACE USERS
      TEMPORARY TABLESPACE TEMP
      QUOTA UNLIMITED ON USERS
    `);
    logSuccess("RPTAPP user created");
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    if (oraErr.errorNum === 1920) {
      logWarning("RPTAPP user already exists — dropping and recreating");
      // Revoke any existing grants first
      try {
        await conn.execute(`REVOKE ALL PRIVILEGES FROM RPTAPP`);
      } catch {}
      try {
        await conn.execute(`DROP USER RPTAPP CASCADE`);
      } catch {}
      await conn.execute(`
        CREATE USER RPTAPP IDENTIFIED BY ${config.password}
        DEFAULT TABLESPACE USERS
        TEMPORARY TABLESPACE TEMP
        QUOTA UNLIMITED ON USERS
      `);
      logSuccess("RPTAPP user recreated");
    } else {
      throw err;
    }
  }

  // Step 2: Grant essential privileges
  logResult("Step 2", "Granting privileges...");
  const grants = [
    "CREATE SESSION",
    "CREATE TABLE",
    "CREATE VIEW",
    "CREATE SEQUENCE",
    "CREATE PROCEDURE",
    "CREATE TYPE",
    "CREATE TRIGGER",
    "CREATE INDEXTYPE",
    "CREATE OPERATOR",
  ];

  for (const grant of grants) {
    try {
      await conn.execute(`GRANT ${grant} TO RPTAPP`);
    } catch (err: unknown) {
      const oraErr = err as { errorNum?: number; message?: string };
      logWarning(`GRANT ${grant} failed (may already exist): ${oraErr.errorNum}`);
    }
  }
  logSuccess("Privileges granted");

  // Step 3: Create the RPTAPP_READ role (for business data access)
  logResult("Step 3", "Creating RPTAPP_READ role...");
  try {
    await conn.execute(`CREATE ROLE RPTAPP_READ`);
    logSuccess("RPTAPP_READ role created");
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    if (oraErr.errorNum === 1921) {
      logWarning("RPTAPP_READ role already exists");
    } else {
      throw err;
    }
  }

  // Grant RPTAPP_READ to RPTAPP
  try {
    await conn.execute(`GRANT RPTAPP_READ TO RPTAPP`);
    logSuccess("RPTAPP_READ granted to RPTAPP");
  } catch {
    logWarning("Grant may already exist");
  }

  // Step 4: Create a test table to verify RPTAPP works
  logResult("Step 4", "Creating RPTAPP test objects...");

  // We need to connect as RPTAPP to create objects in its schema
  const rptappConn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  // Create a test table
  try {
    await rptappConn.execute(`
      CREATE TABLE RPTAPP.DX_TEST_TABLE (
        ID NUMBER GENERATED ALWAYS AS IDENTITY,
        NAME VARCHAR2(100),
        AMOUNT NUMBER(15,2),
        CREATED_AT TIMESTAMP DEFAULT SYSTIMESTAMP,
        PRIMARY KEY (ID)
      )
    `);
    logSuccess("Test table created");
  } catch (err: unknown) {
    const oraErr = err as { errorNum?: number; message?: string };
    if (oraErr.errorNum === 955) {
      logWarning("Test table already exists");
    } else {
      logWarning(`Could not create test table: ${oraErr.message}`);
    }
  }

  // Insert a test row
  try {
    await rptappConn.execute(
      `INSERT INTO RPTAPP.DX_TEST_TABLE (NAME, AMOUNT) VALUES ('DataX Setup', 100.50)`
    );
    await rptappConn.commit();
    logSuccess("Test row inserted");
  } catch {
    logWarning("Could not insert test row");
  }

  await rptappConn.close();

  // Step 5: Verify RPTAPP can connect
  logResult("Step 5", "Verifying RPTAPP connection...");
  const verifyConn = await oracledb.getConnection({
    user: config.user,
    password: config.password,
    connectString: `${config.host}:${config.port}/${config.service}`,
  });

  const r = await verifyConn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM RPTAPP.DX_TEST_TABLE`
  );
  const count = r.rows?.[0]?.CNT ?? 0;
  logResult("RPTAPP can query", `${count} rows`);

  await verifyConn.close();

  console.log(`\n${"=".repeat(60)}`);
  logSuccess("RPTAPP schema setup complete!");
  console.log(`\n  Connection details for Phase 0:`);
  console.log(`    Host:     ${config.host}`);
  console.log(`    Port:     ${config.port}`);
  console.log(`    Service:  ${config.service}`);
  console.log(`    User:     ${config.user}`);
  console.log(`    Password: ${config.password}`);
  console.log(`\n  You can now run: npm run phase0:run`);
  console.log(`${"=".repeat(60)}\n`);

} catch (err) {
  logFail(`Schema setup failed: ${(err as Error).message}`);
  console.error(err);
  process.exitCode = 1;
} finally {
  if (conn) await conn.close().catch(() => {});
}
