import type oracledb from "oracledb";

export interface ReportRow {
  REPORT_ID: number;
  REPORT_NAME: string;
  REPORT_CODE: string;
  DESCRIPTION: string | null;
  CATEGORY_ID: number | null;
  OWNER_USER_ID: number;
  CURRENT_VERSION_ID: number | null;
  IS_ARCHIVED: string;
  CREATED_AT: Date;
  CREATED_BY: string | null;
  UPDATED_AT: Date;
  UPDATED_BY: string | null;
}

export function toDomain(row: ReportRow) {
  return {
    reportId: row.REPORT_ID,
    reportName: row.REPORT_NAME,
    reportCode: row.REPORT_CODE,
    description: row.DESCRIPTION,
    categoryId: row.CATEGORY_ID,
    ownerUserId: row.OWNER_USER_ID,
    currentVersionId: row.CURRENT_VERSION_ID,
    isArchived: row.IS_ARCHIVED === "Y",
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

export async function findById(conn: oracledb.Connection, reportId: number) {
  const result = await conn.execute<ReportRow>(
    `SELECT * FROM REPORTS WHERE REPORT_ID = :1`,
    [reportId]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function findByCode(conn: oracledb.Connection, reportCode: string) {
  const result = await conn.execute<ReportRow>(
    `SELECT * FROM REPORTS WHERE UPPER(REPORT_CODE) = UPPER(:1)`,
    [reportCode]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function insert(
  conn: oracledb.Connection,
  input: {
    reportName: string;
    reportCode: string;
    description?: string;
    categoryId?: number;
    ownerUserId: number;
    createdBy?: string;
  }
) {
  await conn.execute(
    `INSERT INTO REPORTS (REPORT_NAME, REPORT_CODE, DESCRIPTION, CATEGORY_ID, OWNER_USER_ID, CREATED_BY, UPDATED_BY)
     VALUES (:1, :2, :3, :4, :5, :6, :7)`,
    [
      input.reportName,
      input.reportCode,
      input.description ?? null,
      input.categoryId ?? null,
      input.ownerUserId,
      input.createdBy ?? null,
      input.createdBy ?? null,
    ]
  );

  const result = await conn.execute<{ REPORT_ID: number }>(
    `SELECT REPORT_ID FROM REPORTS WHERE UPPER(REPORT_CODE) = UPPER(:1)`,
    [input.reportCode]
  );
  const id = result.rows?.[0]?.REPORT_ID;
  if (!id) throw new Error("Failed to retrieve new report ID");
  return id;
}

export async function update(
  conn: oracledb.Connection,
  reportId: number,
  input: {
    reportName?: string;
    description?: string;
    categoryId?: number | null;
    currentVersionId?: number;
    isArchived?: boolean;
  },
  updatedBy?: string
) {
  const sets: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (input.reportName !== undefined) {
    sets.push(`REPORT_NAME = :${idx++}`);
    binds.push(input.reportName);
  }
  if (input.description !== undefined) {
    sets.push(`DESCRIPTION = :${idx++}`);
    binds.push(input.description);
  }
  if (input.categoryId !== undefined) {
    sets.push(`CATEGORY_ID = :${idx++}`);
    binds.push(input.categoryId);
  }
  if (input.currentVersionId !== undefined) {
    sets.push(`CURRENT_VERSION_ID = :${idx++}`);
    binds.push(input.currentVersionId);
  }
  if (input.isArchived !== undefined) {
    sets.push(`IS_ARCHIVED = :${idx++}`);
    binds.push(input.isArchived ? "Y" : "N");
  }

  if (sets.length === 0) return;

  sets.push(`UPDATED_AT = SYSDATE`);
  if (updatedBy) {
    sets.push(`UPDATED_BY = :${idx++}`);
    binds.push(updatedBy);
  }
  binds.push(reportId);

  await conn.execute(
    `UPDATE REPORTS SET ${sets.join(", ")} WHERE REPORT_ID = :${idx}`,
    binds
  );
}

export async function list(
  conn: oracledb.Connection,
  filter?: { search?: string; categoryId?: number; isArchived?: boolean; ownerUserId?: number },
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
      `(UPPER(REPORT_NAME) LIKE '%' || UPPER(:${lo}) || '%' OR UPPER(REPORT_CODE) LIKE '%' || UPPER(:${hi}) || '%')`
    );
    binds.push(filter.search, filter.search);
  }
  if (filter?.categoryId !== undefined) {
    where.push(`CATEGORY_ID = :${idx++}`);
    binds.push(filter.categoryId);
  }
  if (filter?.isArchived !== undefined) {
    where.push(`IS_ARCHIVED = :${idx++}`);
    binds.push(filter.isArchived ? "Y" : "N");
  }
  if (filter?.ownerUserId !== undefined) {
    where.push(`OWNER_USER_ID = :${idx++}`);
    binds.push(filter.ownerUserId);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM REPORTS ${whereClause}`,
    binds
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute<ReportRow>(
    `SELECT * FROM REPORTS ${whereClause} ORDER BY REPORT_NAME
     OFFSET :${idx} ROWS FETCH NEXT :${idx + 1} ROWS ONLY`,
    [...binds, offset, pageSize]
  );

  return {
    reports: (result.rows ?? []).map(toDomain),
    total,
    page,
    pageSize,
  };
}

export async function listWithDetails(
  conn: oracledb.Connection,
  filter?: { search?: string; categoryId?: number; isArchived?: boolean; publishedOnly?: boolean },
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
      `(UPPER(r.REPORT_NAME) LIKE '%' || UPPER(:${lo}) || '%' OR UPPER(r.REPORT_CODE) LIKE '%' || UPPER(:${hi}) || '%')`
    );
    binds.push(filter.search, filter.search);
  }
  if (filter?.categoryId !== undefined) {
    where.push(`r.CATEGORY_ID = :${idx++}`);
    binds.push(filter.categoryId);
  }
  if (filter?.isArchived !== undefined) {
    where.push(`r.IS_ARCHIVED = :${idx++}`);
    binds.push(filter.isArchived ? "Y" : "N");
  }
  if (filter?.publishedOnly) {
    where.push(`rv.STATUS = 'PUBLISHED'`);
    where.push(`r.IS_ARCHIVED = 'N'`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT
     FROM REPORTS r
     LEFT JOIN REPORT_VERSIONS rv ON rv.VERSION_ID = r.CURRENT_VERSION_ID
     ${whereClause}`,
    binds
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute(
    `SELECT r.*, rc.CATEGORY_NAME, u.USERNAME AS OWNER_USERNAME,
            rv.VERSION_NUMBER AS CURRENT_VERSION_NUMBER, rv.STATUS AS CURRENT_VERSION_STATUS,
            rv.REPORT_MODE AS CURRENT_REPORT_MODE
     FROM REPORTS r
     LEFT JOIN REPORT_CATEGORIES rc ON rc.CATEGORY_ID = r.CATEGORY_ID
     LEFT JOIN USERS u ON u.USER_ID = r.OWNER_USER_ID
     LEFT JOIN REPORT_VERSIONS rv ON rv.VERSION_ID = r.CURRENT_VERSION_ID
     ${whereClause}
     ORDER BY r.REPORT_NAME
     OFFSET :${idx} ROWS FETCH NEXT :${idx + 1} ROWS ONLY`,
    [...binds, offset, pageSize]
  );

  return {
    reports: (result.rows as unknown as Record<string, unknown>[] ?? []).map((row) => ({
      reportId: row.REPORT_ID,
      reportName: row.REPORT_NAME,
      reportCode: row.REPORT_CODE,
      description: row.DESCRIPTION,
      categoryId: row.CATEGORY_ID,
      ownerUserId: row.OWNER_USER_ID,
      currentVersionId: row.CURRENT_VERSION_ID,
      isArchived: row.IS_ARCHIVED === "Y",
      createdAt: row.CREATED_AT,
      updatedAt: row.UPDATED_AT,
      createdBy: row.CREATED_BY,
      updatedBy: row.UPDATED_BY,
      categoryName: row.CATEGORY_NAME,
      ownerUsername: row.OWNER_USERNAME,
      currentVersionNumber: row.CURRENT_VERSION_NUMBER,
      currentVersionStatus: row.CURRENT_VERSION_STATUS,
      currentReportMode: row.CURRENT_REPORT_MODE,
    })),
    total,
    page,
    pageSize,
  };
}
