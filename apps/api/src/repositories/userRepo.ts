import type oracledb from "oracledb";

export interface UserRow {
  USER_ID: number;
  USERNAME: string;
  DISPLAY_NAME: string | null;
  EMAIL: string | null;
  PASSWORD_HASH: string | null;
  AUTH_PROVIDER: string;
  EXTERNAL_SUBJECT: string | null;
  IS_ACTIVE: string;
  MUST_CHANGE_PASSWORD: string;
  FAILED_LOGIN_COUNT: number;
  LOCKED_UNTIL: Date | null;
  LAST_LOGIN_AT: Date | null;
  PASSWORD_CHANGED_AT: Date | null;
  SESSION_EPOCH: number;
  CREATED_AT: Date;
  CREATED_BY: string | null;
  UPDATED_AT: Date;
  UPDATED_BY: string | null;
}

export interface CreateUserInput {
  username: string;
  displayName?: string;
  email?: string;
  passwordHash?: string;
  authProvider?: string;
  createdBy?: string;
}

export interface UpdateUserInput {
  displayName?: string;
  email?: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
}

function toDomain(row: UserRow) {
  return {
    userId: row.USER_ID,
    username: row.USERNAME,
    displayName: row.DISPLAY_NAME,
    email: row.EMAIL,
    passwordHash: row.PASSWORD_HASH,
    authProvider: row.AUTH_PROVIDER,
    isActive: row.IS_ACTIVE === "Y",
    mustChangePassword: row.MUST_CHANGE_PASSWORD === "Y",
    failedLoginCount: row.FAILED_LOGIN_COUNT,
    lockedUntil: row.LOCKED_UNTIL,
    lastLoginAt: row.LAST_LOGIN_AT,
    passwordChangedAt: row.PASSWORD_CHANGED_AT,
    sessionEpoch: row.SESSION_EPOCH,
    createdAt: row.CREATED_AT,
    updatedAt: row.UPDATED_AT,
  };
}

export async function findByUsername(
  conn: oracledb.Connection,
  username: string
) {
  const result = await conn.execute<UserRow>(
    `SELECT * FROM USERS WHERE UPPER(USERNAME) = UPPER(:1)`,
    [username]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function findById(
  conn: oracledb.Connection,
  userId: number
) {
  const result = await conn.execute<UserRow>(
    `SELECT * FROM USERS WHERE USER_ID = :1`,
    [userId]
  );
  const row = result.rows?.[0];
  return row ? toDomain(row) : null;
}

export async function insert(
  conn: oracledb.Connection,
  input: CreateUserInput
) {
  await conn.execute(
    `INSERT INTO USERS (USERNAME, DISPLAY_NAME, EMAIL, PASSWORD_HASH, AUTH_PROVIDER, CREATED_BY, UPDATED_BY)
     VALUES (:1, :2, :3, :4, :5, :6, :7)`,
    [
      input.username,
      input.displayName ?? null,
      input.email ?? null,
      input.passwordHash ?? null,
      input.authProvider ?? "LOCAL",
      input.createdBy ?? null,
      input.createdBy ?? null,
    ]
  );
  const result = await conn.execute<{ USER_ID: number }>(
    `SELECT USER_ID FROM USERS WHERE UPPER(USERNAME) = UPPER(:1)`,
    [input.username]
  );
  const rows = result.rows;
  if (!rows || rows.length === 0) throw new Error("Failed to retrieve new user ID");
  const first = rows[0];
  if (!first) throw new Error("Failed to retrieve new user ID");
  return first.USER_ID;
}

export async function update(
  conn: oracledb.Connection,
  userId: number,
  input: UpdateUserInput,
  updatedBy?: string
) {
  const sets: string[] = [];
  const binds: unknown[] = [];
  let idx = 1;

  if (input.displayName !== undefined) {
    sets.push(`DISPLAY_NAME = :${idx++}`);
    binds.push(input.displayName);
  }
  if (input.email !== undefined) {
    sets.push(`EMAIL = :${idx++}`);
    binds.push(input.email);
  }
  if (input.isActive !== undefined) {
    sets.push(`IS_ACTIVE = :${idx++}`);
    binds.push(input.isActive ? "Y" : "N");
  }
  if (input.mustChangePassword !== undefined) {
    sets.push(`MUST_CHANGE_PASSWORD = :${idx++}`);
    binds.push(input.mustChangePassword ? "Y" : "N");
  }

  if (sets.length === 0) return;

  sets.push(`UPDATED_AT = SYSDATE`);
  if (updatedBy) {
    sets.push(`UPDATED_BY = :${idx++}`);
    binds.push(updatedBy);
  }
  binds.push(userId);

  await conn.execute(
    `UPDATE USERS SET ${sets.join(", ")} WHERE USER_ID = :${idx}`,
    binds
  );
}

export async function setPasswordHash(
  conn: oracledb.Connection,
  userId: number,
  passwordHash: string
) {
  await conn.execute(
    `UPDATE USERS SET PASSWORD_HASH = :1, PASSWORD_CHANGED_AT = SYSDATE, UPDATED_AT = SYSDATE WHERE USER_ID = :2`,
    [passwordHash, userId]
  );
}

export async function incrementFailedLogins(
  conn: oracledb.Connection,
  userId: number
) {
  await conn.execute(
    `UPDATE USERS SET FAILED_LOGIN_COUNT = FAILED_LOGIN_COUNT + 1, UPDATED_AT = SYSDATE WHERE USER_ID = :1`,
    [userId]
  );
}

export async function resetFailedLogins(
  conn: oracledb.Connection,
  userId: number
) {
  await conn.execute(
    `UPDATE USERS SET FAILED_LOGIN_COUNT = 0, LOCKED_UNTIL = NULL, UPDATED_AT = SYSDATE WHERE USER_ID = :1`,
    [userId]
  );
}

export async function setLockedUntil(
  conn: oracledb.Connection,
  userId: number,
  lockedUntil: Date
) {
  await conn.execute(
    `UPDATE USERS SET LOCKED_UNTIL = :1, UPDATED_AT = SYSDATE WHERE USER_ID = :2`,
    [lockedUntil, userId]
  );
}

export async function bumpSessionEpoch(
  conn: oracledb.Connection,
  userId: number
) {
  await conn.execute(
    `UPDATE USERS SET SESSION_EPOCH = SESSION_EPOCH + 1, UPDATED_AT = SYSDATE WHERE USER_ID = :1`,
    [userId]
  );
}

export async function setLastLogin(
  conn: oracledb.Connection,
  userId: number
) {
  await conn.execute(
    `UPDATE USERS SET LAST_LOGIN_AT = SYSDATE, UPDATED_AT = SYSDATE WHERE USER_ID = :1`,
    [userId]
  );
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
    where.push(`(UPPER(USERNAME) LIKE '%' || UPPER(:${lo}) || '%' OR UPPER(DISPLAY_NAME) LIKE '%' || UPPER(:${hi}) || '%')`);
    binds.push(filter.search, filter.search);
  }
  if (filter?.isActive !== undefined) {
    where.push(`IS_ACTIVE = :${idx++}`);
    binds.push(filter.isActive ? "Y" : "N");
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (page - 1) * pageSize;

  const countResult = await conn.execute<{ CNT: number }>(
    `SELECT COUNT(*) AS CNT FROM USERS ${whereClause}`,
    binds
  );
  const total = countResult.rows?.[0]?.CNT ?? 0;

  const result = await conn.execute<UserRow>(
    `SELECT * FROM USERS ${whereClause} ORDER BY USER_ID
     OFFSET :${idx} ROWS FETCH NEXT :${idx + 1} ROWS ONLY`,
    [...binds, offset, pageSize]
  );

  return {
    users: (result.rows ?? []).map(toDomain),
    total,
    page,
    pageSize,
  };
}
