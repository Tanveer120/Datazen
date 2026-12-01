import path from "node:path";
import fs from "node:fs";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { getLogger } from "./config/logger.js";
import { requestId } from "./middleware/requestId.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFound.js";
import { createRateLimiter } from "./utils/rateLimit.js";
import healthRoutes from "./routes/health.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import roleRoutes from "./routes/roles.js";
import dataSourceRoutes from "./routes/dataSources.js";
import reportRoutes from "./routes/reports.js";
import reportPermissionRoutes from "./routes/reportPermissions.js";
import metadataRoutes from "./routes/metadata.js";
import exportRoutes from "./routes/exports.js";
import templateRoutes from "./routes/templates.js";
import visualRoutes from "./routes/visual.js";
import adminRoutes from "./routes/admin.js";
import eventsRoutes from "./routes/events.js";

export function createApp(): express.Express {
  const app = express();

  app.set("trust proxy", env.TRUST_PROXY);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          fontSrc: ["'self'", "https://fonts.gstatic.com"],
          imgSrc: ["'self'", "data:"],
          scriptSrc: ["'self'"],
          connectSrc: ["'self'"],
        },
      },
    })
  );
  app.use(
    cors({
      origin: env.CORS_ORIGINS.split(","),
      credentials: true,
    })
  );

  const globalRateLimiter = createRateLimiter(env.RATE_LIMIT_GLOBAL_PER_MIN, 60_000);
  app.use((req, res, next) => {
    const rl = globalRateLimiter.check(req.ip ?? "unknown");
    if (!rl.allowed) {
      res.status(429).json({ error: { code: "RATE_LIMITED", message: "Too many requests" } });
      return;
    }
    next();
  });
  app.use(requestId);
  app.use(
    pinoHttp({
      logger: getLogger(),
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "*.password",
          "*.refreshToken",
          "*.accessToken",
        ],
        censor: "[REDACTED]",
      },
      quietReqLogger: true,
    })
  );
  app.use(cookieParser());
  app.use((req, _res, next) => {
    if (req.path.startsWith("/api/reports")) return next();
    express.json({ limit: "256kb" })(req, _res, next);
  });
  app.use("/api/reports", express.json({ limit: "5mb" }));

  app.use(healthRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/users", userRoutes);
  app.use("/api/roles", roleRoutes);
  app.use("/api/data-sources", dataSourceRoutes);
  app.use("/api/metadata", metadataRoutes);
  app.use("/api/reports", exportRoutes);
  app.use("/api/reports", templateRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api/reports", reportPermissionRoutes);
  app.use("/api/reports", visualRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api", eventsRoutes);

  if (env.SERVE_STATIC) {
    const staticPath = path.resolve(env.STATIC_DIR);
    if (fs.existsSync(staticPath)) {
      app.use(express.static(staticPath));
      app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api") || req.path === "/health" || req.path === "/ready") {
          return next();
        }
        res.sendFile(path.join(staticPath, "index.html"));
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
