import type oracledb from "oracledb";

export interface DataSourceRow {
  SOURCE_ID: number;
  SOURCE_NAME: string;
  DISPLAY_NAME: string | null;
  ORACLE_OWNER: string;
  ORACLE_NAME: string;
  OBJECT_TYPE: string;
  IS_ACTIVE: string;
  DESCRIPTION: string | null;
  LAST_INTROSPECTED_AT: Date | null;
  CREATED_AT: Date;
  CREATED_BY: string | null;
  UPDATED_AT: Date;
  UPDATED_BY: string | null;
}

export interface DataSourceColumnRow {
  SOURCE_ID: number;
  COLUMN_NAME: string;
  ORDINAL_POSITION: number;
  ORACLE_DATA_TYPE: string;
  DATAX_DATA_TYPE: string;
  DATA_LENGTH: number | null;
  DATA_PRECISION: number | null;
  DATA_SCALE: number | null;
  IS_NULLABLE: string;
  IS_SENSITIVE: string;
}

export function toDomain(row: DataSourceRow) {
  return {
    sourceId: row.SOURCE_ID,
    sourceName: row.SOURCE_NAME,
    displayName: row.DISPLAY_NAME,
    oracleOwner: row.ORACLE_OWNER,
    oracleName: row.ORACLE_NAME,
    objectType: row.OBJECT_TYPE as "TABLE" | "VIEW",
    isActive: row.IS_ACTIVE === "Y",
    description: row.DESCRIPTION,
    lastIntrospectedAt: row.LAST_INTROSPECTED_AT,
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

export function toColumnDomain(row: DataSourceColumnRow) {
  return {
    sourceId: row.SOURCE_ID,
    columnName: row.COLUMN_NAME,
    ordinalPosition: row.ORDINAL_POSITION,
    oracleDataType: row.ORACLE_DATA_TYPE,
    dataxDataType: row.DATAX_DATA_TYPE as "TEXT" | "NUMBER" | "DATE" | "CLOB",
    dataLength: row.DATA_LENGTH,
    dataPrecision: row.DATA_PRECISION,
    dataScale: row.DATA_SCALE,
    isNullable: row.IS_NULLABLE === "Y",
    isSensitive: row.IS_SENSITIVE === "Y",
  };
}

export async function findById(conn: oracledb.Connection, sourceId: number) {
  const result = await conn.execute<DataSourceRow>(
    `SELECT * FROM DATA_SOURCES WHERE SOURCE_ID = :1`,
    [sourceId]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function findByName(conn: oracledb.Connection, sourceName: string) {
  const result = await conn.execute<DataSourceRow>(
    `SELECT * FROM DATA_SOURCES WHERE UPPER(SOURCE_NAME) = UPPER(:1)`,
    [sourceName]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function list(
  conn: oracledb.Connection,
  filter?: { search?: string; isActive?: boolean },
  page = 1,
  pageSize = 50
) {
  const where: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (filter?.search) {
    const lo = idx++;
    const hi = idx++;
    where.push(
      `(UPPER(SOURCE_NAME) LIKE '%' || UPPER(:${lo}) || '%' OR UPPER(DISPLAY_NAME) LIKE '%' || UPPER(:${hi}) || '%')`
    );
    binds.push(filter.search, filter.search);
  }
  if (filter?.isActive !== undefined) {
    where.push(`IS_ACTIVE = :${idx++}`);
    binds.push(filter.isActive ? "Y" : "N");
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM DATA_SOURCES ${whereClause}`,
    binds
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute<DataSourceRow>(
    `SELECT * FROM DATA_SOURCES ${whereClause} ORDER BY SOURCE_NAME
     OFFSET :${idx} ROWS FETCH NEXT :${idx + 1} ROWS ONLY`,
    [...binds, offset, pageSize]
  );

  return {
    sources: (result.rows ?? []).map(toDomain),
    total,
    page,
    pageSize,
  };
}

export async function listActive(conn: oracledb.Connection) {
  const result = await conn.execute<DataSourceRow>(
    `SELECT * FROM DATA_SOURCES WHERE IS_ACTIVE = 'Y' ORDER BY SOURCE_NAME`
  );
  return (result.rows ?? []).map(toDomain);
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    sourceName: string;
    displayName?: string;
    oracleOwner: string;
    oracleName: string;
    objectType: string;
    description?: string;
    createdBy?: string;
  }
) {
  await conn.execute(
    `INSERT INTO DATA_SOURCES (SOURCE_NAME, DISPLAY_NAME, ORACLE_OWNER, ORACLE_NAME, OBJECT_TYPE, DESCRIPTION, CREATED_BY, UPDATED_BY)
     VALUES (:1, :2, :3, :4, :5, :6, :7, :8)`,
    [
      input.sourceName,
      input.displayName ?? null,
      input.oracleOwner,
      input.oracleName,
      input.objectType,
      input.description ?? null,
      input.createdBy ?? null,
      input.createdBy ?? null,
    ]
  );

  const result = await conn.execute<{ SOURCE_ID: number }>(
    `SELECT SOURCE_ID FROM DATA_SOURCES WHERE UPPER(SOURCE_NAME) = UPPER(:1)`,
    [input.sourceName]
  );
  const id = result.rows?.[0]?.SOURCE_ID;
  if (!id) throw new Error("Failed to retrieve new data source ID");
  return id;
}

export async function update(
  conn: oracledb.Connection,
  sourceId: number,
  input: {
    displayName?: string;
    description?: string;
    isActive?: boolean;
    lastIntrospectedAt?: Date;
  },
  updatedBy?: string
) {
  const sets: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (input.displayName !== undefined) {
    sets.push(`DISPLAY_NAME = :${idx++}`);
    binds.push(input.displayName);
  }
  if (input.description !== undefined) {
    sets.push(`DESCRIPTION = :${idx++}`);
    binds.push(input.description);
  }
  if (input.isActive !== undefined) {
    sets.push(`IS_ACTIVE = :${idx++}`);
    binds.push(input.isActive ? "Y" : "N");
  }
  if (input.lastIntrospectedAt !== undefined) {
    sets.push(`LAST_INTROSPECTED_AT = :${idx++}`);
    binds.push(input.lastIntrospectedAt);
  }

  if (sets.length === 0) return;

  sets.push(`UPDATED_AT = SYSDATE`);
  if (updatedBy) {
    sets.push(`UPDATED_BY = :${idx++}`);
    binds.push(updatedBy);
  }
  binds.push(sourceId);

  await conn.execute(
    `UPDATE DATA_SOURCES SET ${sets.join(", ")} WHERE SOURCE_ID = :${idx}`,
    binds
  );
}

export async function deleteColumns(conn: oracledb.Connection, sourceId: number) {
  await conn.execute(`DELETE FROM DATA_SOURCE_COLUMNS WHERE SOURCE_ID = :1`, [sourceId]);
}

export async function insertColumns(
  conn: oracledb.Connection,
  sourceId: number,
  columns: Array<{
    columnName: string;
    ordinalPosition: number;
    oracleDataType: string;
    dataxDataType: string;
    dataLength?: number;
    dataPrecision?: number;
    dataScale?: number;
    isNullable?: boolean;
    isSensitive?: boolean;
  }>
) {
  for (const col of columns) {
    await conn.execute(
      `INSERT INTO DATA_SOURCE_COLUMNS (SOURCE_ID, COLUMN_NAME, ORDINAL_POSITION, ORACLE_DATA_TYPE, DATAX_DATA_TYPE, DATA_LENGTH, DATA_PRECISION, DATA_SCALE, IS_NULLABLE, IS_SENSITIVE)
       VALUES (:1, :2, :3, :4, :5, :6, :7, :8, :9, :10)`,
      [
        sourceId,
        col.columnName,
        col.ordinalPosition,
        col.oracleDataType,
        col.dataxDataType,
        col.dataLength ?? null,
        col.dataPrecision ?? null,
        col.dataScale ?? null,
        col.isNullable !== false ? "Y" : "N",
        col.isSensitive ? "Y" : "N",
      ]
    );
  }
}

export async function getColumns(conn: oracledb.Connection, sourceId: number) {
  const result = await conn.execute<DataSourceColumnRow>(
    `SELECT * FROM DATA_SOURCE_COLUMNS WHERE SOURCE_ID = :1 ORDER BY ORDINAL_POSITION`,
    [sourceId]
  );
  return (result.rows ?? []).map(toColumnDomain);
}
