import "dotenv/config";
import oracledb from "oracledb";

async function main() {
  const conn = await oracledb.getConnection({
    user: process.env.ORACLE_USER!,
    password: process.env.ORACLE_PASSWORD!,
    connectionString: `${process.env.ORACLE_HOST}:${process.env.ORACLE_PORT}/${process.env.ORACLE_SERVICE}`,
  });

  try {
    const r = await conn.execute(
      `SELECT SEARCH_CONDITION FROM ALL_CONSTRAINTS WHERE CONSTRAINT_NAME='CHK_RP_UI' AND OWNER='RPTAPP'`
    );
    console.log("UI_CONTROL constraint:", JSON.stringify(r.rows));
  } finally {
    await conn.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
