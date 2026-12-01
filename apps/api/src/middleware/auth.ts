import type { Request, Response, NextFunction } from "express";
import { verifyAccessToken, type AuthenticatedUser } from "../services/auth/index.js";
import { isMaintenanceModeEnabled } from "../services/maintenanceService.js";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction) {
  let token = "";
  const authHeader = req.headers.authorization;

  if (authHeader?.startsWith("Bearer ")) {
    token = authHeader.slice(7);
  } else if (req.cookies?.accessToken && typeof req.cookies.accessToken === "string") {
    token = req.cookies.accessToken;
  }

  if (!token) {
    res.status(401).json({ error: { code: "AUTH_REQUIRED", message: "Missing or invalid token" } });
    return;
  }

  try {
    const payload = verifyAccessToken(token);
    req.auth = {
      userId: Number(payload.sub),
      username: payload.username as string,
      displayName: payload.displayName as string | null,
      email: payload.email as string | null,
      permissions: payload.permissions as string[],
      sessionId: payload.sessionId as string,
    };

    if (isMaintenanceModeEnabled() && !req.auth.permissions.includes("role.manage")) {
      res.status(503).json({
        error: { code: "MAINTENANCE_MODE", message: "Site is under maintenance will resume services shortly" },
      });
      return;
    }

    next();
  } catch {
    res.status(401).json({ error: { code: "INVALID_TOKEN", message: "Invalid or expired token" } });
  }
}

export function authorize(...requiredPermissions: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      res.status(401).json({ error: { code: "AUTH_REQUIRED", message: "Authentication required" } });
      return;
    }
    for (const perm of requiredPermissions) {
      if (!req.auth.permissions.includes(perm)) {
        res.status(403).json({
          error: { code: "FORBIDDEN", message: `Permission denied: ${perm}` },
        });
        return;
      }
    }
    next();
  };
}
