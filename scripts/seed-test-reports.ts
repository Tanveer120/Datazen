import oracledb from "oracledb";

async function main() {
  oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
  const conn = await oracledb.getConnection({
    user: process.env.ORACLE_USER || "RPTAPP",
    password: process.env.ORACLE_PASSWORD || "tiger",
    connectionString: `${process.env.ORACLE_HOST || "localhost"}:${process.env.ORACLE_PORT || "1521"}/${process.env.ORACLE_SERVICE || "XEPDB1"}`,
  });
  await conn.execute("ALTER SESSION SET TIME_ZONE = 'UTC'");

  console.log("=== Seeding data sources ===");

  await conn.execute(`
    MERGE INTO DATA_SOURCES ds USING (
      SELECT 'oracle_objects' AS NAME, 'Oracle Objects Catalog' AS DN,
             'ALL_OBJECTS' AS OWN, 'ALL_OBJECTS' AS OBJ, 'VIEW' AS OTYPE FROM DUAL
    ) src ON (ds.SOURCE_NAME = src.NAME)
    WHEN NOT MATCHED THEN INSERT (SOURCE_NAME, DISPLAY_NAME, ORACLE_OWNER, ORACLE_NAME, OBJECT_TYPE, IS_ACTIVE, CREATED_BY)
      VALUES (src.NAME, src.DN, src.OWN, src.OBJ, src.OTYPE, 'Y', 'seed')
    WHEN MATCHED THEN UPDATE SET DISPLAY_NAME = src.DN, IS_ACTIVE = 'Y'
  `);

  await conn.execute(`
    MERGE INTO DATA_SOURCES ds USING (
      SELECT 'oracle_tables' AS NAME, 'Oracle Tables' AS DN,
             'ALL_TABLES' AS OWN, 'ALL_TABLES' AS OBJ, 'VIEW' AS OTYPE FROM DUAL
    ) src ON (ds.SOURCE_NAME = src.NAME)
    WHEN NOT MATCHED THEN INSERT (SOURCE_NAME, DISPLAY_NAME, ORACLE_OWNER, ORACLE_NAME, OBJECT_TYPE, IS_ACTIVE, CREATED_BY)
      VALUES (src.NAME, src.DN, src.OWN, src.OBJ, src.OTYPE, 'Y', 'seed')
    WHEN MATCHED THEN UPDATE SET DISPLAY_NAME = src.DN, IS_ACTIVE = 'Y'
  `);

  await conn.execute(`
    MERGE INTO DATA_SOURCES ds USING (
      SELECT 'user_tab_cols' AS NAME, 'Table Columns' AS DN,
             'USER_TAB_COLUMNS' AS OWN, 'USER_TAB_COLUMNS' AS OBJ, 'VIEW' AS OTYPE FROM DUAL
    ) src ON (ds.SOURCE_NAME = src.NAME)
    WHEN NOT MATCHED THEN INSERT (SOURCE_NAME, DISPLAY_NAME, ORACLE_OWNER, ORACLE_NAME, OBJECT_TYPE, IS_ACTIVE, CREATED_BY)
      VALUES (src.NAME, src.DN, src.OWN, src.OBJ, src.OTYPE, 'Y', 'seed')
    WHEN MATCHED THEN UPDATE SET DISPLAY_NAME = src.DN, IS_ACTIVE = 'Y'
  `);

  const dsRow = await conn.execute<{ SOURCE_ID: number }>("SELECT SOURCE_ID FROM DATA_SOURCES WHERE SOURCE_NAME = 'oracle_objects'");
  const dsId = (dsRow.rows as Record<string, unknown>[])[0]?.SOURCE_ID as number;
  if (dsId) {
    const cols = await conn.execute<{ COLUMN_NAME: string; DATA_TYPE: string; COLUMN_ID: number }>(
      "SELECT COLUMN_NAME, DATA_TYPE, COLUMN_ID FROM ALL_TAB_COLUMNS WHERE OWNER = 'SYS' AND TABLE_NAME = 'ALL_OBJECTS' ORDER BY COLUMN_ID"
    );
    for (const col of (cols.rows as Record<string, unknown>[])) {
      const daxType = (["NUMBER", "FLOAT", "INTEGER", "BINARY_FLOAT", "BINARY_DOUBLE"].includes(col.DATA_TYPE as string)) ? "NUMBER" : "TEXT";
      await conn.execute(`
        MERGE INTO DATA_SOURCE_COLUMNS dc USING (
          SELECT :1 AS SID, :2 AS CN FROM DUAL
        ) src ON (dc.SOURCE_ID = src.SID AND dc.COLUMN_NAME = src.CN)
        WHEN NOT MATCHED THEN INSERT (SOURCE_ID, COLUMN_NAME, ORACLE_DATA_TYPE, DATAX_DATA_TYPE, ORDINAL_POSITION, IS_NULLABLE, IS_SENSITIVE)
          VALUES (src.SID, src.CN, :3, :4, :5, 'Y', 'N')
      `, [dsId, col.COLUMN_NAME, col.DATA_TYPE, daxType, col.COLUMN_ID]);
    }
  }
  await conn.commit();
  console.log("Data sources seeded.\n");

  // Clean up any previously seeded reports (cascade deletes versions, columns, filters, params)
  const existing = await conn.execute<{ REPORT_ID: number }>(
    "SELECT REPORT_ID FROM REPORTS WHERE CREATED_BY = 'seed'"
  );
  if ((existing.rows as Record<string, unknown>[]).length > 0) {
    const ids = (existing.rows as Record<string, unknown>[]).map(r => r.REPORT_ID);
    // Null out CURRENT_VERSION_ID to avoid FK issues, then delete versions (cascades), then reports
    await conn.execute("UPDATE REPORTS SET CURRENT_VERSION_ID = NULL WHERE CREATED_BY = 'seed'");
    for (const id of ids) {
      await conn.execute("DELETE FROM REPORT_VERSIONS WHERE REPORT_ID = :1", [id]);
    }
    await conn.execute("DELETE FROM REPORTS WHERE CREATED_BY = 'seed'");
    await conn.commit();
    console.log(`Cleaned ${ids.length} previously seeded reports.\n`);
  }

  console.log("=== Seeding reports ===");

  async function seedReport(opts: {
    name: string; code: string; desc: string; catId: number;
    sqlMode: "WRAP" | "PLACEHOLDER"; sql: string;
    status: "PUBLISHED" | "DRAFT";
    columns: Array<{ key: string; alias: string; expr: string; label: string; type: string; order: number }>;
    filters?: Array<{ key: string; label: string; expr: string; type: string; order: number; ops: string }>;
    params?: Array<{ name: string; label: string; type: string }>;
    timeout?: number;
  }) {
    // PL/SQL with positional binds, matching executionRepo pattern
    const rptResult = await conn.execute(
      `DECLARE
         l_id NUMBER;
       BEGIN
         INSERT INTO REPORTS (REPORT_NAME, REPORT_CODE, DESCRIPTION, CATEGORY_ID, OWNER_USER_ID, IS_ARCHIVED, CREATED_BY)
         VALUES (:1, :2, :3, :4, 3, 'N', 'seed')
         RETURNING REPORT_ID INTO l_id;
         :5 := l_id;
       END;`,
      [
        opts.name,
        opts.code,
        opts.desc,
        opts.catId,
        { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      ]
    );
    const rptId = (rptResult.outBinds as unknown as number[])[0];

    const verResult = await conn.execute(
      `DECLARE
         l_id NUMBER;
       BEGIN
         INSERT INTO REPORT_VERSIONS (REPORT_ID, VERSION_NUMBER, STATUS, REPORT_MODE, SQL_MODE, SQL_TEXT, TIMEOUT_SECONDS, DEFINITION_HASH, CREATED_BY)
         VALUES (:1, 1, :2, 'SQL', :3, :4, :5, :6, 'seed')
         RETURNING VERSION_ID INTO l_id;
         :7 := l_id;
       END;`,
      [
        rptId,
        opts.status,
        opts.sqlMode,
        opts.sql,
        opts.timeout ?? 60,
        `seed_${opts.code}`,
        { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      ]
    );
    const verId = (verResult.outBinds as unknown as number[])[0];

    await conn.execute("UPDATE REPORTS SET CURRENT_VERSION_ID = :1 WHERE REPORT_ID = :2", [verId, rptId]);

    for (const c of opts.columns) {
      await conn.execute(`
        INSERT INTO REPORT_COLUMNS (VERSION_ID, COLUMN_KEY, RESULT_ALIAS, SOURCE_EXPRESSION, DISPLAY_LABEL, DATAX_DATA_TYPE, IS_SELECTABLE, IS_DEFAULT_OUTPUT, IS_SORTABLE, DISPLAY_ORDER)
        VALUES (:1, :2, :3, :4, :5, :6, 'Y', 'Y', 'Y', :7)
      `, [verId, c.key, c.alias, c.expr, c.label, c.type, c.order]);
    }

    for (const f of (opts.filters ?? [])) {
      await conn.execute(`
        INSERT INTO REPORT_FILTER_FIELDS (VERSION_ID, FIELD_KEY, DISPLAY_LABEL, EXPRESSION, DATAX_DATA_TYPE, IS_CASE_INSENSITIVE, VALUE_SOURCE, DISPLAY_ORDER)
        VALUES (:1, :2, :3, :4, :5, 'Y', 'NONE', :6)
      `, [verId, f.key, f.label, f.expr, f.type, f.order]);
    }

    for (const p of (opts.params ?? [])) {
      await conn.execute(`
        INSERT INTO REPORT_PARAMETERS (VERSION_ID, PARAM_NAME, DISPLAY_LABEL, DATAX_DATA_TYPE, IS_REQUIRED, IS_MULTI_VALUE, UI_CONTROL, DISPLAY_ORDER)
        VALUES (:1, :2, :3, :4, 'Y', 'N', :5, 1)
      `, [verId, p.name, p.label, p.type, p.type]);
    }

    console.log(`  ${opts.name} (ID=${rptId}, ver=${verId}, ${opts.status})`);
  }

  await seedReport({
    name: "Object Inventory", code: "OBJ_INV_001", desc: "All database objects by type and status", catId: 2,
    sqlMode: "WRAP",
    sql: "SELECT OWNER, OBJECT_NAME, OBJECT_ID, OBJECT_TYPE, STATUS, CREATED, LAST_DDL_TIME FROM ALL_OBJECTS WHERE 1=1",
    status: "PUBLISHED",
    columns: [
      { key: "owner", alias: "OWNER", expr: '"DX_BASE"."OWNER"', label: "Owner", type: "TEXT", order: 1 },
      { key: "object_name", alias: "OBJECT_NAME", expr: '"DX_BASE"."OBJECT_NAME"', label: "Object Name", type: "TEXT", order: 2 },
      { key: "object_id", alias: "OBJECT_ID", expr: '"DX_BASE"."OBJECT_ID"', label: "Object ID", type: "NUMBER", order: 3 },
      { key: "object_type", alias: "OBJECT_TYPE", expr: '"DX_BASE"."OBJECT_TYPE"', label: "Type", type: "TEXT", order: 4 },
      { key: "status", alias: "STATUS", expr: '"DX_BASE"."STATUS"', label: "Status", type: "TEXT", order: 5 },
      { key: "created", alias: "CREATED", expr: '"DX_BASE"."CREATED"', label: "Created", type: "DATE", order: 6 },
      { key: "last_ddl_time", alias: "LAST_DDL_TIME", expr: '"DX_BASE"."LAST_DDL_TIME"', label: "Last DDL", type: "DATE", order: 7 },
    ],
    filters: [
      { key: "owner", label: "Owner", expr: '"DX_BASE"."OWNER"', type: "TEXT", order: 1, ops: "EQ,NE,LIKE,IN,NOT_IN" },
      { key: "object_type", label: "Object Type", expr: '"DX_BASE"."OBJECT_TYPE"', type: "TEXT", order: 2, ops: "EQ,NE,LIKE,IN,NOT_IN" },
      { key: "status", label: "Status", expr: '"DX_BASE"."STATUS"', type: "TEXT", order: 3, ops: "EQ,NE" },
    ],
  });

  await seedReport({
    name: "Table Catalog", code: "TBL_CAT_001", desc: "Oracle tables with row counts", catId: 2,
    sqlMode: "WRAP",
    sql: "SELECT OWNER, TABLE_NAME, NUM_ROWS, BLOCKS, LAST_ANALYZED FROM ALL_TABLES WHERE 1=1",
    status: "PUBLISHED",
    columns: [
      { key: "owner", alias: "OWNER", expr: '"DX_BASE"."OWNER"', label: "Owner", type: "TEXT", order: 1 },
      { key: "table_name", alias: "TABLE_NAME", expr: '"DX_BASE"."TABLE_NAME"', label: "Table Name", type: "TEXT", order: 2 },
      { key: "num_rows", alias: "NUM_ROWS", expr: '"DX_BASE"."NUM_ROWS"', label: "Row Count", type: "NUMBER", order: 3 },
      { key: "blocks", alias: "BLOCKS", expr: '"DX_BASE"."BLOCKS"', label: "Blocks", type: "NUMBER", order: 4 },
      { key: "last_analyzed", alias: "LAST_ANALYZED", expr: '"DX_BASE"."LAST_ANALYZED"', label: "Last Analyzed", type: "DATE", order: 5 },
    ],
    filters: [
      { key: "owner", label: "Owner", expr: '"DX_BASE"."OWNER"', type: "TEXT", order: 1, ops: "EQ,NE,LIKE,IN,NOT_IN" },
      { key: "table_name", label: "Table Name", expr: '"DX_BASE"."TABLE_NAME"', type: "TEXT", order: 2, ops: "EQ,NE,LIKE,IN,NOT_IN" },
    ],
  });

  await seedReport({
    name: "Column Definitions", code: "COL_DEF_001", desc: "Column metadata for RPTAPP tables", catId: 8,
    sqlMode: "WRAP",
    sql: "SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, DATA_LENGTH, NULLABLE, COLUMN_ID FROM USER_TAB_COLUMNS WHERE 1=1",
    status: "DRAFT",
    columns: [
      { key: "table_name", alias: "TABLE_NAME", expr: '"DX_BASE"."TABLE_NAME"', label: "Table", type: "TEXT", order: 1 },
      { key: "column_name", alias: "COLUMN_NAME", expr: '"DX_BASE"."COLUMN_NAME"', label: "Column", type: "TEXT", order: 2 },
      { key: "data_type", alias: "DATA_TYPE", expr: '"DX_BASE"."DATA_TYPE"', label: "Data Type", type: "TEXT", order: 3 },
      { key: "data_length", alias: "DATA_LENGTH", expr: '"DX_BASE"."DATA_LENGTH"', label: "Length", type: "NUMBER", order: 4 },
      { key: "nullable", alias: "NULLABLE", expr: '"DX_BASE"."NULLABLE"', label: "Nullable", type: "TEXT", order: 5 },
      { key: "column_id", alias: "COLUMN_ID", expr: '"DX_BASE"."COLUMN_ID"', label: "Column #", type: "NUMBER", order: 6 },
    ],
    filters: [
      { key: "table_name", label: "Table Name", expr: '"DX_BASE"."TABLE_NAME"', type: "TEXT", order: 1, ops: "EQ,NE,LIKE,IN,NOT_IN" },
    ],
  });

  await seedReport({
    name: "Index Analysis", code: "IDX_ANA_001", desc: "Index metadata filtered by owner", catId: 2,
    sqlMode: "PLACEHOLDER",
    sql: "SELECT OWNER, INDEX_NAME, TABLE_NAME, UNIQUENESS, NUM_ROWS, DISTINCT_KEYS FROM ALL_INDEXES WHERE OWNER = :P_OWNER",
    status: "PUBLISHED",
    columns: [
      { key: "owner", alias: "OWNER", expr: '"DX_BASE"."OWNER"', label: "Owner", type: "TEXT", order: 1 },
      { key: "index_name", alias: "INDEX_NAME", expr: '"DX_BASE"."INDEX_NAME"', label: "Index Name", type: "TEXT", order: 2 },
      { key: "table_name", alias: "TABLE_NAME", expr: '"DX_BASE"."TABLE_NAME"', label: "Table", type: "TEXT", order: 3 },
      { key: "uniqueness", alias: "UNIQUENESS", expr: '"DX_BASE"."UNIQUENESS"', label: "Uniqueness", type: "TEXT", order: 4 },
      { key: "num_rows", alias: "NUM_ROWS", expr: '"DX_BASE"."NUM_ROWS"', label: "Rows", type: "NUMBER", order: 5 },
      { key: "distinct_keys", alias: "DISTINCT_KEYS", expr: '"DX_BASE"."DISTINCT_KEYS"', label: "Distinct Keys", type: "NUMBER", order: 6 },
    ],
    filters: [
      { key: "p_owner", label: "Owner Schema", expr: ':P_OWNER', type: "TEXT", order: 1, ops: "EQ" },
    ],
    params: [
      { name: "P_OWNER", label: "Owner Schema", type: "TEXT" },
    ],
  });

  await seedReport({
    name: "DataZen Schema Summary", code: "DX_SCHEMA", desc: "RPTAPP schema tables and row counts", catId: 8,
    sqlMode: "WRAP",
    sql: "SELECT TABLE_NAME, NUM_ROWS, BLOCKS, LAST_ANALYZED FROM USER_TABLES ORDER BY TABLE_NAME",
    status: "PUBLISHED",
    columns: [
      { key: "table_name", alias: "TABLE_NAME", expr: '"DX_BASE"."TABLE_NAME"', label: "Table", type: "TEXT", order: 1 },
      { key: "num_rows", alias: "NUM_ROWS", expr: '"DX_BASE"."NUM_ROWS"', label: "Rows", type: "NUMBER", order: 2 },
      { key: "blocks", alias: "BLOCKS", expr: '"DX_BASE"."BLOCKS"', label: "Blocks", type: "NUMBER", order: 3 },
      { key: "last_analyzed", alias: "LAST_ANALYZED", expr: '"DX_BASE"."LAST_ANALYZED"', label: "Last Analyzed", type: "DATE", order: 4 },
    ],
  });

  await seedReport({
    name: "Audit Trail", code: "AUDIT_TRAIL", desc: "Recent system audit events", catId: 3,
    sqlMode: "WRAP",
    sql: "SELECT EVENT_CATEGORY, EVENT_TYPE, OUTCOME, ACTOR_USERNAME, TARGET_TYPE, TARGET_LABEL, OCCURRED_AT FROM AUDIT_EVENTS WHERE 1=1 ORDER BY OCCURRED_AT DESC",
    status: "PUBLISHED",
    columns: [
      { key: "event_category", alias: "EVENT_CATEGORY", expr: '"DX_BASE"."EVENT_CATEGORY"', label: "Category", type: "TEXT", order: 1 },
      { key: "event_type", alias: "EVENT_TYPE", expr: '"DX_BASE"."EVENT_TYPE"', label: "Event", type: "TEXT", order: 2 },
      { key: "outcome", alias: "OUTCOME", expr: '"DX_BASE"."OUTCOME"', label: "Outcome", type: "TEXT", order: 3 },
      { key: "actor_username", alias: "ACTOR_USERNAME", expr: '"DX_BASE"."ACTOR_USERNAME"', label: "Actor", type: "TEXT", order: 4 },
      { key: "target_type", alias: "TARGET_TYPE", expr: '"DX_BASE"."TARGET_TYPE"', label: "Target Type", type: "TEXT", order: 5 },
      { key: "target_label", alias: "TARGET_LABEL", expr: '"DX_BASE"."TARGET_LABEL"', label: "Target", type: "TEXT", order: 6 },
      { key: "occurred_at", alias: "OCCURRED_AT", expr: '"DX_BASE"."OCCURRED_AT"', label: "When", type: "DATE", order: 7 },
    ],
    filters: [
      { key: "event_category", label: "Category", expr: '"DX_BASE"."EVENT_CATEGORY"', type: "TEXT", order: 1, ops: "EQ,NE" },
      { key: "outcome", label: "Outcome", expr: '"DX_BASE"."OUTCOME"', type: "TEXT", order: 2, ops: "EQ,NE" },
      { key: "actor_username", label: "Actor", expr: '"DX_BASE"."ACTOR_USERNAME"', type: "TEXT", order: 3, ops: "EQ,LIKE" },
    ],
  });

  await conn.commit();
  await conn.close();

  console.log("\n=== SEED COMPLETE ===");
  console.log("6 reports seeded: 5 PUBLISHED, 1 DRAFT");
}

main().catch((err) => {
  console.error("Seed failed:", err.message);
  process.exit(1);
});
