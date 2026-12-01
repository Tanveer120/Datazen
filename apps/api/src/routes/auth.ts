import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import { LocalAuthProvider, login, refreshTokens, logout, logoutAll, type AuthenticatedUser } from "../services/auth/index.js";
import { authenticate } from "../middleware/auth.js";
import { isMaintenanceModeEnabled } from "../services/maintenanceService.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validationError, unauthorizedError } from "../domain/errors/AppError.js";
import { createRateLimiter } from "../utils/rateLimit.js";
import { env } from "../config/env.js";

const router = Router();
const loginRateLimiter = createRateLimiter(env.RATE_LIMIT_LOGIN_PER_5MIN, 5 * 60 * 1000);

function checkLoginRateLimit(req: Request, res: Response, next: NextFunction) {
  const key = `${req.ip ?? "unknown"}:${String(req.body?.username ?? "").toLowerCase()}`;
  const rl = loginRateLimiter.check(key);
  if (!rl.allowed) {
    res.status(429).json({
      error: { code: "RATE_LIMITED", message: "Too many login attempts. Please try again later." },
    });
    return;
  }
  next();
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string) {
  const isProd = env.NODE_ENV === "production";
  res.cookie("accessToken", accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/api",
    maxAge: env.JWT_EXPIRES_MINUTES * 60 * 1000,
  });
  res.cookie("refreshToken", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "strict",
    path: "/api/auth",
    maxAge: env.REFRESH_ABSOLUTE_TTL_SEC * 1000,
  });
}

function clearAuthCookies(res: Response) {
  const isProd = env.NODE_ENV === "production";
  res.clearCookie("accessToken", { httpOnly: true, secure: isProd, sameSite: "strict", path: "/api" });
  res.clearCookie("refreshToken", { httpOnly: true, secure: isProd, sameSite: "strict", path: "/api/auth" });
}

const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(255),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

router.post("/login", checkLoginRateLimit, asyncHandler(async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const result = await login(conn, parsed.data.username, parsed.data.password, LocalAuthProvider, {
      ipAddress: req.ip ?? "unknown",
      userAgent: req.headers["user-agent"] as string,
    });

    await conn.commit();

    if (isMaintenanceModeEnabled() && !result.permissions.includes("role.manage")) {
      res.status(503).json({
        error: { code: "MAINTENANCE_MODE", message: "Site is under maintenance will resume services shortly" },
      });
      return;
    }

    setAuthCookies(res, result.accessToken, result.refreshToken);

    const response: AuthenticatedUser & { expiresIn: number } = {
      userId: result.userId,
      username: result.username,
      displayName: result.displayName,
      email: result.email,
      permissions: result.permissions,
      sessionId: result.sessionId,
      expiresIn: result.expiresIn,
    };
    res.json(response);
  } finally {
    await conn.close();
  }
}));

router.post("/refresh", asyncHandler(async (req: Request, res: Response) => {
  const parsed = refreshSchema.safeParse(req.body ?? {});
  const token = (req.cookies?.refreshToken as string | undefined) || (parsed.success ? parsed.data.refreshToken : undefined);
  if (!token) {
    throw validationError("Refresh token required");
  }

  const conn = await getConnection();
  try {
    const result = await refreshTokens(conn, token, {
      ipAddress: req.ip ?? "unknown",
      userAgent: req.headers["user-agent"] as string,
    });

    await conn.commit();

    setAuthCookies(res, result.accessToken, result.refreshToken);

    const response: AuthenticatedUser & { expiresIn: number } = {
      userId: result.userId,
      username: result.username,
      displayName: result.displayName,
      email: result.email,
      permissions: result.permissions,
      sessionId: result.sessionId,
      expiresIn: result.expiresIn,
    };
    res.json(response);
  } finally {
    await conn.close();
  }
}));

router.post("/logout", authenticate, asyncHandler(async (req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    if (req.auth) {
      await logout(conn, req.auth.sessionId, {
        actorUserId: req.auth.userId,
        actorUsername: req.auth.username,
        ipAddress: req.ip ?? "unknown",
        userAgent: req.headers["user-agent"] as string,
      });
    }
    await conn.commit();
    clearAuthCookies(res);
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.post("/logout-all", authenticate, asyncHandler(async (req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    if (req.auth) {
      await logoutAll(conn, req.auth.userId, {
        actorUserId: req.auth.userId,
        actorUsername: req.auth.username,
        ipAddress: req.ip ?? "unknown",
        userAgent: req.headers["user-agent"] as string,
      });
    }
    await conn.commit();
    clearAuthCookies(res);
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.get("/me", authenticate, asyncHandler(async (req: Request, res: Response) => {
  if (!req.auth) {
    throw unauthorizedError();
  }
  res.json({
    userId: req.auth.userId,
    username: req.auth.username,
    displayName: req.auth.displayName,
    email: req.auth.email,
    permissions: req.auth.permissions,
  });
}));

export default router;
