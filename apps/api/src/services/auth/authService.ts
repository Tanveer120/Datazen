import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import type oracledb from "oracledb";
import { env } from "../../config/env.js";
import * as userRepo from "../../repositories/userRepo.js";
import * as sessionRepo from "../../repositories/sessionRepo.js";
import * as roleRepo from "../../repositories/roleRepo.js";
import { emitAudit } from "../auditService.js";
import type { AuthProvider } from "./authProvider.js";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface AuthenticatedUser {
  userId: number;
  username: string;
  displayName: string | null;
  email: string | null;
  permissions: string[];
  sessionId: string;
}

const MAX_FAILED_LOGINS = env.LOGIN_MAX_ATTEMPTS;
const LOCKOUT_MINUTES = env.LOGIN_LOCKOUT_MINUTES;
const REFRESH_SLIDING_MS = env.REFRESH_TTL_SEC * 1000;
const REFRESH_ABSOLUTE_MS = env.REFRESH_ABSOLUTE_TTL_SEC * 1000;

export function verifyAccessToken(token: string): jwt.JwtPayload {
  return jwt.verify(token, env.JWT_SECRET, {
    algorithms: ["HS256"],
    issuer: "datax-api",
  }) as jwt.JwtPayload;
}

function generateRefreshToken(): string {
  return randomBytes(40).toString("hex");
}

export async function login(
  conn: oracledb.Connection,
  username: string,
  password: string,
  provider: AuthProvider,
  meta?: { ipAddress?: string; userAgent?: string }
): Promise<AuthenticatedUser & TokenPair> {
  const user = await userRepo.findByUsername(conn, username);
  if (!user) {
    await emitAudit(conn, {
      eventCategory: "auth",
      eventType: "auth.login",
      outcome: "FAILURE",
      targetId: username,
      detailJson: { reason: "user_not_found" },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    throw new Error("Invalid credentials");
  }

  if (!user.isActive) {
    await emitAudit(conn, {
      eventCategory: "auth",
      eventType: "auth.login",
      outcome: "FAILURE",
      actorUserId: user.userId,
      actorUsername: user.username,
      detailJson: { reason: "account_disabled" },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    throw new Error("Account disabled");
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await emitAudit(conn, {
      eventCategory: "auth",
      eventType: "auth.login",
      outcome: "FAILURE",
      actorUserId: user.userId,
      actorUsername: user.username,
      detailJson: { reason: "account_locked", lockedUntil: user.lockedUntil.toISOString() },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    throw new Error("Account locked");
  }

  if (!user.passwordHash) {
    await emitAudit(conn, {
      eventCategory: "auth",
      eventType: "auth.login",
      outcome: "FAILURE",
      actorUserId: user.userId,
      actorUsername: user.username,
      detailJson: { reason: "no_password_set" },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    throw new Error("Invalid credentials");
  }

  const valid = await provider.verifyPassword(password, user.passwordHash);
  if (!valid) {
    await userRepo.incrementFailedLogins(conn, user.userId);
    if (user.failedLoginCount + 1 >= MAX_FAILED_LOGINS) {
      const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60_000);
      await userRepo.setLockedUntil(conn, user.userId, lockUntil);
      await emitAudit(conn, {
        eventCategory: "auth",
        eventType: "auth.login",
        outcome: "FAILURE",
        actorUserId: user.userId,
        actorUsername: user.username,
        detailJson: { reason: "account_locked", failedAttempts: user.failedLoginCount + 1 },
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
      });
      throw new Error("Account locked");
    }
    await emitAudit(conn, {
      eventCategory: "auth",
      eventType: "auth.login",
      outcome: "FAILURE",
      actorUserId: user.userId,
      actorUsername: user.username,
      detailJson: { reason: "bad_password", failedAttempts: user.failedLoginCount + 1 },
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });
    throw new Error("Invalid credentials");
  }

  await userRepo.resetFailedLogins(conn, user.userId);
  await userRepo.setLastLogin(conn, user.userId);
  await userRepo.bumpSessionEpoch(conn, user.userId);

  const permissions = await roleRepo.getEffectivePermissions(conn, user.userId);
  const sessionId = randomBytes(16).toString("hex");
  const refreshToken = generateRefreshToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_SLIDING_MS);
  const absoluteExpiresAt = new Date(now.getTime() + REFRESH_ABSOLUTE_MS);

  await sessionRepo.insert(conn, {
    sessionId,
    userId: user.userId,
    refreshToken,
    expiresAt,
    absoluteExpiresAt,
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });

  const accessToken = jwt.sign(
    {
      sub: user.userId,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      permissions,
      sessionId,
      epoch: user.sessionEpoch + 1,
    },
    env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: `${env.JWT_EXPIRES_MINUTES}m`, issuer: "datax-api" }
  );

  await emitAudit(conn, {
    eventCategory: "auth",
    eventType: "auth.login",
    outcome: "SUCCESS",
    actorUserId: user.userId,
    actorUsername: user.username,
    detailJson: { permissions: permissions.length },
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });

  return {
    userId: user.userId,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    permissions,
    sessionId,
    accessToken,
    refreshToken,
    expiresIn: env.JWT_EXPIRES_MINUTES * 60,
  };
}

export async function refreshTokens(
  conn: oracledb.Connection,
  refreshToken: string,
  meta?: { ipAddress?: string; userAgent?: string }
): Promise<AuthenticatedUser & TokenPair> {
  const session = await sessionRepo.findByTokenHash(conn, refreshToken);
  if (!session) {
    throw new Error("Invalid session");
  }
  if (session.REVOKED_AT) {
    if (session.REVOKE_REASON === "rotated") {
      // Possible token theft: revoke all active sessions for this user
      await sessionRepo.revokeAllForUser(conn, session.USER_ID, "token_reuse_detected");
      await conn.commit();
    }
    throw new Error("Session revoked");
  }
  if (new Date(session.ABSOLUTE_EXPIRES_AT) < new Date()) {
    throw new Error("Session expired");
  }
  if (new Date(session.EXPIRES_AT) < new Date()) {
    throw new Error("Session expired");
  }

  const userId = session.USER_ID;

  const user = await userRepo.findById(conn, userId);
  if (!user || !user.isActive) {
    throw new Error("Account not available");
  }

  await sessionRepo.markRotated(conn, session.SESSION_ID);

  const permissions = await roleRepo.getEffectivePermissions(conn, user.userId);
  const newSessionId = randomBytes(16).toString("hex");
  const newRefreshToken = generateRefreshToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + REFRESH_SLIDING_MS);
  const absoluteExpiresAt = new Date(now.getTime() + REFRESH_ABSOLUTE_MS);

  await sessionRepo.insert(conn, {
    sessionId: newSessionId,
    userId: user.userId,
    refreshToken: newRefreshToken,
    expiresAt,
    absoluteExpiresAt,
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
    rotatedFrom: session.SESSION_ID,
  });

  const accessToken = jwt.sign(
    {
      sub: user.userId,
      username: user.username,
      displayName: user.displayName,
      email: user.email,
      permissions,
      sessionId: newSessionId,
      epoch: user.sessionEpoch,
    },
    env.JWT_SECRET,
    { algorithm: "HS256", expiresIn: `${env.JWT_EXPIRES_MINUTES}m`, issuer: "datax-api" }
  );

  return {
    userId: user.userId,
    username: user.username,
    displayName: user.displayName,
    email: user.email,
    permissions,
    sessionId: newSessionId,
    accessToken,
    refreshToken: newRefreshToken,
    expiresIn: env.JWT_EXPIRES_MINUTES * 60,
  };
}

export async function logout(
  conn: oracledb.Connection,
  sessionId: string,
  meta?: { actorUserId?: number; actorUsername?: string; ipAddress?: string; userAgent?: string }
) {
  await sessionRepo.revoke(conn, sessionId, "logout");
  await emitAudit(conn, {
    eventCategory: "auth",
    eventType: "auth.logout",
    outcome: "SUCCESS",
    actorUserId: meta?.actorUserId,
    actorUsername: meta?.actorUsername,
    targetId: sessionId,
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });
}

export async function logoutAll(
  conn: oracledb.Connection,
  userId: number,
  meta?: { actorUserId?: number; actorUsername?: string; ipAddress?: string; userAgent?: string }
) {
  await sessionRepo.revokeAllForUser(conn, userId, "logout_all");
  await emitAudit(conn, {
    eventCategory: "auth",
    eventType: "auth.logout_all",
    outcome: "SUCCESS",
    actorUserId: meta?.actorUserId ?? userId,
    actorUsername: meta?.actorUsername,
    targetId: String(userId),
    ipAddress: meta?.ipAddress,
    userAgent: meta?.userAgent,
  });
}
