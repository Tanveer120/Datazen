import type oracledb from "oracledb";

export interface RoleRow {
  ROLE_ID: number;
  ROLE_CODE: string;
  ROLE_NAME: string;
  DESCRIPTION: string | null;
  IS_SYSTEM: string;
  CREATED_AT: Date;
  UPDATED_AT: Date;
}

function toDomain(row: RoleRow) {
  return {
    roleId: row.ROLE_ID,
    roleCode: row.ROLE_CODE,
    roleName: row.ROLE_NAME,
    description: row.DESCRIPTION,
    isSystem: row.IS_SYSTEM === "Y",
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

export async function listRoles(conn: oracledb.Connection) {
  const result = await conn.execute<RoleRow>(
    `SELECT * FROM ROLES ORDER BY ROLE_ID`
  );
  return (result.rows ?? []).map(toDomain);
}

export async function getRoleWithPermissions(
  conn: oracledb.Connection,
  roleId: number
) {
  const roleResult = await conn.execute<RoleRow>(
    `SELECT * FROM ROLES WHERE ROLE_ID = :1`,
    [roleId]
  );
  const role = roleResult.rows?.[0];
  if (!role) return null;

  const permResult = await conn.execute<{ PERMISSION_CODE: string }>(
    `SELECT PERMISSION_CODE FROM ROLE_PERMISSIONS WHERE ROLE_ID = :1 ORDER BY PERMISSION_CODE`,
    [roleId]
  );

  return {
    ...toDomain(role),
    permissions: (permResult.rows ?? []).map((r) => r.PERMISSION_CODE),
  };
}

export async function getRoleByCode(
  conn: oracledb.Connection,
  roleCode: string
) {
  const result = await conn.execute<RoleRow>(
    `SELECT * FROM ROLES WHERE UPPER(ROLE_CODE) = UPPER(:1)`,
    [roleCode]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function getUserRoles(
  conn: oracledb.Connection,
  userId: number
) {
  const result = await conn.execute<RoleRow>(
    `SELECT r.* FROM ROLES r
     JOIN USER_ROLES ur ON r.ROLE_ID = ur.ROLE_ID
     WHERE ur.USER_ID = :1
     ORDER BY r.ROLE_ID`,
    [userId]
  );
  return (result.rows ?? []).map(toDomain);
}

export async function getEffectivePermissions(
  conn: oracledb.Connection,
  userId: number
) {
  const result = await conn.execute<{ PERMISSION_CODE: string }>(
    `SELECT DISTINCT rp.PERMISSION_CODE
     FROM ROLE_PERMISSIONS rp
     JOIN USER_ROLES ur ON rp.ROLE_ID = ur.ROLE_ID
     WHERE ur.USER_ID = :1
     ORDER BY rp.PERMISSION_CODE`,
    [userId]
  );
  return (result.rows ?? []).map((r) => r.PERMISSION_CODE);
}

export async function replaceUserRoles(
  conn: oracledb.Connection,
  userId: number,
  roleIds: number[],
  grantedBy?: string
) {
  await conn.execute(`DELETE FROM USER_ROLES WHERE USER_ID = :1`, [userId]);
  for (const roleId of roleIds) {
    await conn.execute(
      `INSERT INTO USER_ROLES (USER_ID, ROLE_ID, GRANTED_BY) VALUES (:1, :2, :3)`,
      [userId, roleId, grantedBy ?? null]
    );
  }
}

export async function listAllPermissions(conn: oracledb.Connection) {
  const result = await conn.execute<{ PERMISSION_CODE: string; DESCRIPTION: string | null; CATEGORY: string | null }>(
    `SELECT PERMISSION_CODE, DESCRIPTION, CATEGORY FROM PERMISSIONS ORDER BY CATEGORY, PERMISSION_CODE`
  );
  return result.rows ?? [];
}
