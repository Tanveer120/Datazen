import type oracledb from "oracledb";

export type GranteeType = "ROLE" | "USER";

export interface ReportPermissionRow {
  PERMISSION_ID: number;
  REPORT_ID: number;
  GRANTEE_TYPE: string;
  GRANTEE_ID: number;
  CAN_RUN: string;
  CAN_EXPORT: string;
  CAN_EDIT: string;
  GRANTED_AT: Date;
  GRANTED_BY: string | null;
}

export interface ReportColumnRestrictionRow {
  RESTRICTION_ID: number;
  REPORT_ID: number;
  COLUMN_KEY: string;
  GRANTEE_TYPE: string;
  GRANTEE_ID: number;
  IS_HIDDEN: string;
  CREATED_AT: Date;
  CREATED_BY: string | null;
}

export function toPermissionDomain(row: ReportPermissionRow) {
  return {
    permissionId: row.PERMISSION_ID,
    reportId: row.REPORT_ID,
    granteeType: row.GRANTEE_TYPE as GranteeType,
    granteeId: row.GRANTEE_ID,
    canRun: row.CAN_RUN === "Y",
    canExport: row.CAN_EXPORT === "Y",
    canEdit: row.CAN_EDIT === "Y",
    grantedAt: row.GRANTED_AT,
    grantedBy: row.GRANTED_BY,
  };
}

export function toRestrictionDomain(row: ReportColumnRestrictionRow) {
  return {
    restrictionId: row.RESTRICTION_ID,
    reportId: row.REPORT_ID,
    columnKey: row.COLUMN_KEY,
    granteeType: row.GRANTEE_TYPE as GranteeType,
    granteeId: row.GRANTEE_ID,
    isHidden: row.IS_HIDDEN === "Y",
  };
}

export async function listByReportId(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<ReportPermissionRow>(
    `SELECT * FROM REPORT_PERMISSIONS WHERE REPORT_ID = :1 ORDER BY GRANTEE_TYPE, GRANTEE_ID`,
    [reportId]
  );
  return (result.rows ?? []).map(toPermissionDomain);
}

export async function findPermission(
  conn: oracledb.Connection,
  reportId: number,
  granteeType: GranteeType,
  granteeId: number
) {
  const result = await conn.execute<ReportPermissionRow>(
    `SELECT * FROM REPORT_PERMISSIONS WHERE REPORT_ID = :1 AND GRANTEE_TYPE = :2 AND GRANTEE_ID = :3`,
    [reportId, granteeType, granteeId]
  );
  const row = result.rows?.[0];
  return row ? toPermissionDomain(row) : null;
}

export async function upsertPermission(
  conn: oracledb.Connection,
  reportId: number,
  granteeType: GranteeType,
  granteeId: number,
  flags: { canRun?: boolean; canExport?: boolean; canEdit?: boolean },
  grantedBy?: string
) {
  const existing = await findPermission(conn, reportId, granteeType, granteeId);
  if (existing) {
    const sets: string[] = [];
    const binds: unknown[] = [];
    let idx = 1;

    if (flags.canRun !== undefined) {
      sets.push(`CAN_RUN = :${idx++}`);
      binds.push(flags.canRun ? "Y" : "N");
    }
    if (flags.canExport !== undefined) {
      sets.push(`CAN_EXPORT = :${idx++}`);
      binds.push(flags.canExport ? "Y" : "N");
    }
    if (flags.canEdit !== undefined) {
      sets.push(`CAN_EDIT = :${idx++}`);
      binds.push(flags.canEdit ? "Y" : "N");
    }

    if (sets.length === 0) return;
    binds.push(existing.permissionId);

    await conn.execute(
      `UPDATE REPORT_PERMISSIONS SET ${sets.join(", ")} WHERE PERMISSION_ID = :${idx}`,
      binds
    );
  } else {
    await conn.execute(
      `INSERT INTO REPORT_PERMISSIONS (REPORT_ID, GRANTEE_TYPE, GRANTEE_ID, CAN_RUN, CAN_EXPORT, CAN_EDIT, GRANTED_BY)
       VALUES (:1, :2, :3, :4, :5, :6, :7)`,
      [
        reportId,
        granteeType,
        granteeId,
        flags.canRun ? "Y" : "N",
        flags.canExport ? "Y" : "N",
        flags.canEdit ? "Y" : "N",
        grantedBy ?? null,
      ]
    );
  }
}

export async function deleteByReportId(conn: oracledb.Connection, reportId: number) {
  await conn.execute(`DELETE FROM REPORT_PERMISSIONS WHERE REPORT_ID = :1`, [reportId]);
}

export async function replaceByReportId(
  conn: oracledb.Connection,
  reportId: number,
  grants: Array<{
    granteeType: GranteeType;
    granteeId: number;
    canRun?: boolean;
    canExport?: boolean;
    canEdit?: boolean;
  }>,
  grantedBy?: string
) {
  await deleteByReportId(conn, reportId);
  for (const g of grants) {
    await upsertPermission(conn, reportId, g.granteeType, g.granteeId, g, grantedBy);
  }
}

export async function getEffectiveGrantsForUser(
  conn: oracledb.Connection,
  reportId: number,
  userId: number,
  userRoleIds: number[]
) {
  let rows: ReportPermissionRow[];

  if (userRoleIds.length === 0) {
    const result = await conn.execute<ReportPermissionRow>(
      `SELECT * FROM REPORT_PERMISSIONS
       WHERE REPORT_ID = :1 AND GRANTEE_TYPE = 'USER' AND GRANTEE_ID = :2`,
      [reportId, userId]
    );
    rows = result.rows ?? [];
  } else {
    const placeholders = userRoleIds.map((_, i) => `:${i + 3}`).join(",");
    const result = await conn.execute<ReportPermissionRow>(
      `SELECT * FROM REPORT_PERMISSIONS
       WHERE REPORT_ID = :1
         AND (
           (GRANTEE_TYPE = 'USER' AND GRANTEE_ID = :2)
           OR (GRANTEE_TYPE = 'ROLE' AND GRANTEE_ID IN (${placeholders}))
         )`,
      [reportId, userId, ...userRoleIds]
    );
    rows = result.rows ?? [];
  }

  const domains = rows.map(toPermissionDomain);

  return {
    canRun: domains.some((r) => r.canRun),
    canExport: domains.some((r) => r.canExport),
    canEdit: domains.some((r) => r.canEdit),
  };
}

export async function listColumnRestrictions(
  conn: oracledb.Connection,
  reportId: number
) {
  const result = await conn.execute<ReportColumnRestrictionRow>(
    `SELECT * FROM REPORT_COLUMN_RESTRICTIONS WHERE REPORT_ID = :1`,
    [reportId]
  );
  return (result.rows ?? []).map(toRestrictionDomain);
}

export async function replaceColumnRestrictions(
  conn: oracledb.Connection,
  reportId: number,
  restrictions: Array<{
    columnKey: string;
    granteeType: GranteeType;
    granteeId: number;
    isHidden?: boolean;
  }>,
  createdBy?: string
) {
  await conn.execute(`DELETE FROM REPORT_COLUMN_RESTRICTIONS WHERE REPORT_ID = :1`, [reportId]);
  for (const r of restrictions) {
    await conn.execute(
      `INSERT INTO REPORT_COLUMN_RESTRICTIONS (REPORT_ID, COLUMN_KEY, GRANTEE_TYPE, GRANTEE_ID, IS_HIDDEN, CREATED_BY)
       VALUES (:1, :2, :3, :4, :5, :6)`,
      [
        reportId,
        r.columnKey,
        r.granteeType,
        r.granteeId,
        r.isHidden !== false ? "Y" : "N",
        createdBy ?? null,
      ]
    );
  }
}
