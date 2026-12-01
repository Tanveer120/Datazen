import "dotenv/config";
import oracledb from "oracledb";

async function main() {
  const conn = await oracledb.getConnection({
    user: process.env.ORACLE_USER!,
    password: process.env.ORACLE_PASSWORD!,
    connectionString: `${process.env.ORACLE_HOST}:${process.env.ORACLE_PORT}/${process.env.ORACLE_SERVICE}`,
  });
  try {
    await conn.execute(
      "INSERT INTO ROLE_PERMISSIONS (ROLE_ID, PERMISSION_CODE) VALUES (:1, :2)",
      [3, "report.create"]
    );
    await conn.commit();
    console.log("Added report.create to USER role (ID=3)");

    const r = await conn.execute("SELECT PERMISSION_CODE FROM ROLE_PERMISSIONS WHERE ROLE_ID=3 ORDER BY PERMISSION_CODE");
    console.log("USER role now has:", r.rows?.map((row: any) => row[0]).join(", "));
  } finally {
    await conn.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
