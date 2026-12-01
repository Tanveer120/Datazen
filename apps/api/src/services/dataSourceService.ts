import type oracledb from "oracledb";
import * as dataSourceRepo from "../repositories/dataSourceRepo.js";

function mapOracleType(oracleType: string): "TEXT" | "NUMBER" | "DATE" | "CLOB" {
  const t = oracleType.toUpperCase();
  if (t.startsWith("VARCHAR") || t.startsWith("CHAR") || t.startsWith("NVARCHAR") || t === "RAW" || t === "LONG") return "TEXT";
  if (t.startsWith("NUMBER") || t === "FLOAT" || t === "BINARY_FLOAT" || t === "BINARY_DOUBLE" || t.includes("INTEGER")) return "NUMBER";
  if (t.startsWith("DATE") || t.startsWith("TIMESTAMP")) return "DATE";
  if (t === "CLOB" || t === "NCLOB") return "CLOB";
  return "TEXT";
}

interface OwnerObjectRow { OWNER: string; OBJECT_NAME: string; OBJECT_TYPE: string; }
interface ColumnMetaRow { COLUMN_NAME: string; COLUMN_ID: number; DATA_TYPE: string; DATA_LENGTH: number | null; DATA_PRECISION: number | null; DATA_SCALE: number | null; NULLABLE: string; }

export async function listAvailableObjects(conn: oracledb.Connection) {
  const result = await conn.execute<OwnerObjectRow>(
    `SELECT OWNER, TABLE_NAME AS OBJECT_NAME, 'TABLE' AS OBJECT_TYPE
     FROM ALL_TABLES
     WHERE OWNER IN (SELECT GRANTEE FROM ALL_TAB_PRIVS WHERE GRANTABLE = 'YES' UNION SELECT 'RPTAPP' FROM DUAL)
     UNION ALL
     SELECT OWNER, VIEW_NAME AS OBJECT_NAME, 'VIEW' AS OBJECT_TYPE
     FROM ALL_VIEWS
     WHERE OWNER IN (SELECT GRANTEE FROM ALL_TAB_PRIVS WHERE GRANTABLE = 'YES' UNION SELECT 'RPTAPP' FROM DUAL)
     ORDER BY OWNER, OBJECT_NAME`
  );
  return (result.rows ?? []).map((r) => ({
    owner: r.OWNER,
    objectName: r.OBJECT_NAME,
    objectType: r.OBJECT_TYPE,
  }));
}

export async function introspectObject(
  conn: oracledb.Connection,
  oracleOwner: string,
  oracleName: string,
  _objectType: string
) {
  const result = await conn.execute<ColumnMetaRow>(
    `SELECT COLUMN_NAME, DATA_TYPE, DATA_LENGTH, DATA_PRECISION, DATA_SCALE, NULLABLE, COLUMN_ID
     FROM ALL_TAB_COLUMNS
     WHERE OWNER = UPPER(:1) AND TABLE_NAME = UPPER(:2)
     ORDER BY COLUMN_ID`,
    [oracleOwner, oracleName]
  );

  return (result.rows ?? []).map((r) => ({
    columnName: r.COLUMN_NAME,
    ordinalPosition: r.COLUMN_ID,
    oracleDataType: r.DATA_TYPE,
    dataxDataType: mapOracleType(r.DATA_TYPE),
    dataLength: r.DATA_LENGTH ?? undefined,
    dataPrecision: r.DATA_PRECISION ?? undefined,
    dataScale: r.DATA_SCALE ?? undefined,
    isNullable: r.NULLABLE === "Y",
  }));
}

export async function register(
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
  const existing = await dataSourceRepo.findByName(conn, input.sourceName);
  if (existing) throw new Error("Data source name already exists");

  const sourceId = await dataSourceRepo.insert(conn, input);
  const columns = await introspectObject(conn, input.oracleOwner, input.oracleName, input.objectType);

  await dataSourceRepo.insertColumns(conn, sourceId, columns);
  await dataSourceRepo.update(
    conn,
    sourceId,
    { lastIntrospectedAt: new Date() },
    input.createdBy
  );

  await conn.commit();
  return { sourceId, columnCount: columns.length };
}

export async function reIntrospect(
  conn: oracledb.Connection,
  sourceId: number,
  updatedBy?: string
) {
  const source = await dataSourceRepo.findById(conn, sourceId);
  if (!source) throw new Error("Data source not found");

  const currentColumns = await dataSourceRepo.getColumns(conn, sourceId);
  const newColumns = await introspectObject(conn, source.oracleOwner, source.oracleName, source.objectType);

  const currentNames = new Set(currentColumns.map((c) => c.columnName));
  const newNames = new Set(newColumns.map((c) => c.columnName));

  const added = newColumns.filter((c) => !currentNames.has(c.columnName));
  const removed = currentColumns.filter((c) => !newNames.has(c.columnName));
  const existing = currentColumns.filter((c) => newNames.has(c.columnName));

  await dataSourceRepo.deleteColumns(conn, sourceId);
  await dataSourceRepo.insertColumns(conn, sourceId, newColumns);
  await dataSourceRepo.update(conn, sourceId, { lastIntrospectedAt: new Date() }, updatedBy);
  await conn.commit();

  return {
    added: added.map((c) => c.columnName),
    removed: removed.map((c) => c.columnName),
    unchanged: existing.length,
    total: newColumns.length,
  };
}

export async function deactivate(
  conn: oracledb.Connection,
  sourceId: number,
  updatedBy?: string
) {
  const source = await dataSourceRepo.findById(conn, sourceId);
  if (!source) throw new Error("Data source not found");
  await dataSourceRepo.update(conn, sourceId, { isActive: false }, updatedBy);
  await conn.commit();
}
