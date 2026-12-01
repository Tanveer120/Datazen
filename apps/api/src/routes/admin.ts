/**
 * Admin Routes
 *
 * Endpoints for administrators to view audit logs, system status, and restart the API.
 */

import { Router, type Request, type Response } from "express";
import oracledb from "oracledb";
import { getConnection } from "../oracle/pool.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { logger } from "../config/logger.js";
import { isMaintenanceModeEnabled, setMaintenanceMode } from "../services/maintenanceService.js";
import { broadcastEvent } from "../services/sseService.js";

const router = Router();
router.use(authenticate);
router.use(authorize("role.manage"));

// ---------- Audit log ----------

router.get(
  "/audit",
  asyncHandler(async (req: Request, res: Response) => {
    const page = parseInt(req.query.page as string) || 1;
    const pageSize = Math.min(parseInt(req.query.pageSize as string) || 50, 200);
    const category = req.query.category as string | undefined;
    const eventType = req.query.eventType as string | undefined;
    const outcome = req.query.outcome as string | undefined;
    const search = req.query.search as string | undefined;

    const conn = await getConnection();
    try {
      const where: string[] = [];
      const binds: unknown[] = [];
      let idx = 1;

      if (category) {
        where.push(`EVENT_CATEGORY = :${idx++}`);
        binds.push(category);
      }
      if (eventType) {
        where.push(`EVENT_TYPE = :${idx++}`);
        binds.push(eventType);
      }
      if (outcome) {
        where.push(`OUTCOME = :${idx++}`);
        binds.push(outcome);
      }
      if (search) {
        const lo = idx++;
        const hi = idx++;
        where.push(`(UPPER(ACTOR_USERNAME) LIKE '%' || UPPER(:${lo}) || '%' OR UPPER(TARGET_LABEL) LIKE '%' || UPPER(:${hi}) || '%')`);
        binds.push(search, search);
      }

      const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
      const offset = (page - 1) * pageSize;

      const countResult = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS CNT FROM AUDIT_EVENTS ${whereClause}`,
        binds
      );
      const total = countResult.rows?.[0]?.CNT ?? 0;

      const result = await conn.execute(
        `SELECT EVENT_ID, EVENT_CATEGORY, EVENT_TYPE, OUTCOME, ACTOR_USER_ID, ACTOR_USERNAME,
                TARGET_TYPE, TARGET_ID, TARGET_LABEL, DETAIL_JSON, REQUEST_ID,
                IP_ADDRESS, USER_AGENT, OCCURRED_AT
         FROM AUDIT_EVENTS ${whereClause}
         ORDER BY OCCURRED_AT DESC
         OFFSET :${idx} ROWS FETCH NEXT :${idx + 1} ROWS ONLY`,
        [...binds, offset, pageSize],
        { 
          outFormat: oracledb.OUT_FORMAT_OBJECT,
          fetchInfo: { DETAIL_JSON: { type: oracledb.STRING } }
        } as any
      );

      const rows = ((result.rows ?? []) as Record<string, unknown>[]).map((r) => ({
        eventId: r.EVENT_ID,
        eventCategory: r.EVENT_CATEGORY,
        eventType: r.EVENT_TYPE,
        outcome: r.OUTCOME,
        actorUserId: r.ACTOR_USER_ID,
        actorUsername: r.ACTOR_USERNAME,
        targetType: r.TARGET_TYPE,
        targetId: r.TARGET_ID,
        targetLabel: r.TARGET_LABEL,
        detailJson: r.DETAIL_JSON ? (() => { try { return JSON.parse(r.DETAIL_JSON as string); } catch { return null; } })() : null,
        requestId: r.REQUEST_ID,
        ipAddress: r.IP_ADDRESS,
        occurredAt: r.OCCURRED_AT,
      }));

      res.json({ events: rows, total, page, pageSize });
    } finally {
      await conn.close();
    }
  })
);

// ---------- Maintenance Mode ----------

router.post(
  "/maintenance/enable",
  asyncHandler(async (req: Request, res: Response) => {
    setMaintenanceMode(true, (req as any).auth?.username);
    // Broadcast immediate logout event to all connected clients
    broadcastEvent("MAINTENANCE_MODE", { enabled: true });
    res.json({ success: true, maintenanceMode: true });
  })
);

router.post(
  "/maintenance/disable",
  asyncHandler(async (req: Request, res: Response) => {
    setMaintenanceMode(false, (req as any).auth?.username);
    res.json({ success: true, maintenanceMode: false });
  })
);

// ---------- System status ----------

router.get(
  "/status",
  asyncHandler(async (_req: Request, res: Response) => {
    const conn = await getConnection();
    try {
      const poolResult = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS CNT FROM USER_TABLES WHERE TABLE_NAME LIKE 'DX_%' OR TABLE_NAME LIKE 'REPORT_%' OR TABLE_NAME LIKE 'DATA_%'`
      );
      const tableCount = poolResult.rows?.[0]?.CNT ?? 0;

      const userResult = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS CNT FROM USERS WHERE IS_ACTIVE = 'Y'`
      );
      const activeUsers = userResult.rows?.[0]?.CNT ?? 0;

      const reportResult = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS CNT FROM REPORTS WHERE IS_ARCHIVED = 'N'`
      );
      const activeReports = reportResult.rows?.[0]?.CNT ?? 0;

      const executionResult = await conn.execute<{ CNT: number }>(
        `SELECT COUNT(*) AS CNT FROM REPORT_EXECUTIONS WHERE CREATED_AT > SYSTIMESTAMP - INTERVAL '1' DAY`
      );
      const executionsLast24h = executionResult.rows?.[0]?.CNT ?? 0;
      const memoryUsage = process.memoryUsage();

      res.json({
        tableCount,
        activeUsers,
        activeReports,
        executionsLast24h,
        uptimeSec: Math.floor(process.uptime()),
        memoryMB: Math.round(memoryUsage.rss / 1024 / 1024),
        maintenanceMode: isMaintenanceModeEnabled(),
      });
    } finally {
      await conn.close();
    }
  })
);

// ---------- Restart API ----------

router.post(
  "/restart",
  asyncHandler(async (_req: Request, res: Response) => {
    res.json({ message: "Server is restarting..." });

    setTimeout(() => {
      // Trigger graceful shutdown via SIGTERM so process managers (PM2, systemd, etc.) handle restart
      logger.info("Admin requested server restart. Emitting SIGTERM...");
      process.emit("SIGTERM");
    }, 600);
  })
);

// ---------- Audit file management ----------

import { listAuditFolders, cleanupAuditFolders, resolveAuditFile } from "../services/auditFileService.js";
import * as auditRepo from "../repositories/auditRepo.js";
import path from "node:path";

// Download an audit file
router.get(
  "/audit/files/:date/:filename",
  asyncHandler(async (req: Request, res: Response) => {
    const dateFolder = String(req.params.date);
    const fileName = String(req.params.filename);

    const filePath = resolveAuditFile(dateFolder, fileName);
    if (!filePath) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Audit file not found" } });
      return;
    }

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}"`);
    res.sendFile(path.resolve(filePath));
  })
);

// List audit date folders
router.get(
  "/audit/folders",
  asyncHandler(async (_req: Request, res: Response) => {
    const folders = await listAuditFolders();
    res.json({ folders });
  })
);

// Delete audit date folders
router.delete(
  "/audit/folders",
  asyncHandler(async (req: Request, res: Response) => {
    const dates = req.body?.dates as string[] | undefined;
    if (!dates || !Array.isArray(dates) || dates.length === 0) {
      res.status(400).json({ error: { code: "VALIDATION", message: "Provide an array of date strings to delete" } });
      return;
    }

    const result = await cleanupAuditFolders(dates);
    
    if (result.deleted.length > 0) {
      const conn = await getConnection();
      try {
        await auditRepo.scrubAuditFilesFromLogs(conn, result.deleted);
        await conn.commit();
      } catch (err) {
        logger.error({ err }, "Failed to scrub DB logs during audit folder cleanup");
      } finally {
        await conn.close();
      }
    }

    logger.info({ deleted: result.deleted, errors: result.errors }, "Admin audit cleanup");
    res.json(result);
  })
);

export default router;
