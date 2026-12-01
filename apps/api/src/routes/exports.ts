/**
 * Export Routes
 *
 * Handles XLSX export download via signed tokens.
 * Mounted at /api/reports — the GET /export/:token/download route
 * must be registered BEFORE the /:reportId routes to avoid conflicts.
 */

import { Router, type Request, type Response } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { consumeDownloadToken } from "../services/downloadToken.js";
import { exportReport } from "../services/exportService.js";
import { getConnection } from "../oracle/pool.js";
import { validationError } from "../domain/errors/AppError.js";
import { env } from "../config/env.js";

const router = Router();

router.get(
  "/export/:token/download",
  asyncHandler(async (req: Request, res: Response) => {
    const token = String(req.params.token);
    if (!token) throw validationError("Missing download token");

    // Validate and consume the token (single-use)
    const payload = consumeDownloadToken(token);
    if (!payload) {
      res.status(401).json({
        error: {
          code: "EXPORT_TOKEN_INVALID",
          message: "Invalid, expired, or already-used download token",
        },
      });
      return;
    }

    // Set timeout for the export query
    const timeoutMs = env.EXPORT_TIMEOUT_SEC * 1000;
    req.setTimeout(timeoutMs);
    res.setTimeout(timeoutMs);

    const conn = await getConnection();
    try {
      const { buffer, rowCount, reportName } = await exportReport(conn, {
        reportId: payload.reportId,
        versionId: payload.versionId,
        userId: payload.userId,
        username: payload.username,
        parameters: payload.parameters,
        filterTree: payload.filterTree as Parameters<typeof exportReport>[1]["filterTree"],
        sorts: payload.sorts as Parameters<typeof exportReport>[1]["sorts"],
        selectedColumns: payload.selectedColumns,
        replaceAuditFiles: payload.replaceAuditFiles,
      });

      // Sanitize filename
      const safeName = reportName
        .replace(/[^a-zA-Z0-9_\- ]/g, "")
        .trim()
        .replace(/\s+/g, "_")
        .slice(0, 64);
      const timestamp = new Date().toISOString().slice(0, 10);
      const filename = `${safeName}_${timestamp}.xlsx`;

      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.setHeader("Content-Length", String(buffer.length));
      res.setHeader("X-Export-Rows", String(rowCount));

      res.end(buffer);
    } finally {
      await conn.close();
    }
  })
);

export default router;
