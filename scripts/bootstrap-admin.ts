import oracledb from "oracledb";
import * as userRepo from "../apps/api/src/repositories/userRepo.js";
import * as roleRepo from "../apps/api/src/repositories/roleRepo.js";
import { LocalAuthProvider } from "../apps/api/src/services/auth/localProvider.js";

async function main() {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;

  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    throw new Error("ADMIN_PASSWORD environment variable is required");
  }
  const displayName = process.env.ADMIN_DISPLAY_NAME || "System Administrator";
  const email = process.env.ADMIN_EMAIL || "admin@datazen.local";

  const oracleUser = process.env.ORACLE_USER;
  const oraclePass = process.env.ORACLE_PASSWORD;
  if (!oracleUser || !oraclePass) {
    throw new Error("ORACLE_USER and ORACLE_PASSWORD environment variables are required");
  }
  const oracleHost = process.env.ORACLE_HOST || "localhost";
  const oraclePort = process.env.ORACLE_PORT || "1521";
  const oracleService = process.env.ORACLE_SERVICE || "XEPDB1";

  console.log("Connecting to Oracle...");
  const conn = await oracledb.getConnection({
    user: oracleUser,
    password: oraclePass,
    connectString: `${oracleHost}:${oraclePort}/${oracleService}`,
  });
  await conn.execute("ALTER SESSION SET TIME_ZONE = 'Asia/Kolkata'");

  try {
    const existing = await userRepo.findByUsername(conn, username);
    if (existing) {
      console.log(`User '${username}' already exists (ID: ${existing.userId}). Skipping.`);
      return;
    }

    const hash = await LocalAuthProvider.hashPassword(password);
    const userId = await userRepo.insert(conn, {
      username,
      displayName,
      email,
      passwordHash: hash,
      authProvider: "LOCAL",
      createdBy: "bootstrap",
    });

    const sysAdminRole = await roleRepo.getRoleByCode(conn, "SYS_ADMIN");
    if (sysAdminRole) {
      await roleRepo.replaceUserRoles(conn, userId, [sysAdminRole.roleId], "bootstrap");
      console.log(`Assigned SYS_ADMIN role to user '${username}'.`);
    }

    await conn.commit();

    console.log(`Bootstrap admin user created successfully:`);
    console.log(`  Username: ${username}`);
    console.log(`  Display: ${displayName}`);
    console.log(`  Email: ${email}`);
    console.log(`  User ID: ${userId}`);
  } finally {
    await conn.close();
  }
}

main().catch((err) => {
  console.error("Bootstrap failed:", err);
  process.exit(1);
});
