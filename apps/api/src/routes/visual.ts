/**
 * Visual Report Routes
 *
 * Endpoints for the Visual Builder Mode:
 *   POST /versions/:versionId/visual/preview      — Preview SQL from a visual definition
 *   POST /versions/:versionId/visual/preview-run  — Execute preview and return sample rows
 *   POST /:reportId/visual/save                   — Save/update a visual definition to a draft
 *   GET  /versions/:versionId/visual              — Retrieve the visual definition from a version
 */

import { Router, type Request, type Response } from "express";
import { getConnection } from "../oracle/pool.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validationError, notFoundError } from "../domain/errors/AppError.js";
import * as visualReportService from "../services/visualReportService.js";
import * as reportVersionRepo from "../repositories/reportVersionRepo.js";

const router = Router();
router.use(authenticate);

// ---------- Preview: generate SQL from a visual definition without saving ----------

router.post(
  "/versions/:versionId/visual/preview",
  authorize("report.create"),
  asyncHandler(async (req: Request, res: Response) => {
    const versionId = parseInt(String(req.params.versionId));
    if (isNaN(versionId)) throw validationError("Invalid version ID");

    const { visualDef } = req.body;
    if (!visualDef) throw validationError("visualDef is required");

    const result = visualReportService.previewVisualDefinition(visualDef);
    res.json(result);
  })
);

// ---------- Preview Run: execute the visual query and return sample rows ----------

router.post(
  "/versions/:versionId/visual/preview-run",
  authorize("report.create"),
  asyncHandler(async (req: Request, res: Response) => {
    const versionId = parseInt(String(req.params.versionId));
    if (isNaN(versionId)) throw validationError("Invalid version ID");

    const { visualDef } = req.body;
    if (!visualDef) throw validationError("visualDef is required");

    const conn = await getConnection();
    try {
      const result = visualReportService.previewVisualDefinition(visualDef);
      if (!result.valid) {
        res.status(400).json({
          message: "Validation failed",
          errors: result.errors,
        });
        return;
      }

      // Execute with a row limit
      const sql = result.sql.replace(/;$/, "");
      const limitedSql = `SELECT * FROM (${sql}) WHERE ROWNUM <= 100`;

      let execResult;
      try {
        execResult = await conn.execute(limitedSql, [], {
          outFormat: 4002, // OUT_FORMAT_OBJECT
        });
      } catch (dbErr: any) {
        res.status(400).json({
          message: `Database execution failed: ${dbErr.message || String(dbErr)}`,
          errors: [dbErr.message || String(dbErr)],
        });
        return;
      }

      const columns = execResult.metaData?.map((m) => ({
        name: String(m.name ?? ""),
        dbType: String((m as Record<string, unknown>).dbTypeName ?? ""),
      })) ?? [];

      // Convert object rows to array rows for the frontend
      const colNames = columns.map((c) => c.name);
      const rows = (execResult.rows ?? []).map((row: any) =>
        colNames.map((name) => row[name] ?? null)
      );

      res.json({
        sql: result.sql,
        columns,
        rows,
        rowCount: rows.length,
      });
    } finally {
      await conn.close();
    }
  })
);

// ---------- Save: persist a visual definition to a draft version ----------

router.post(
  "/:reportId/visual/save",
  authorize("report.create"),
  asyncHandler(async (req: Request, res: Response) => {
    const reportId = parseInt(String(req.params.reportId));
    if (isNaN(reportId)) throw validationError("Invalid report ID");

    const { visualDef, versionId } = req.body;
    if (!visualDef) throw validationError("visualDef is required");

    const conn = await getConnection();
    try {
      // If versionId is provided, verify it belongs to this report
      if (versionId) {
        const version = await reportVersionRepo.findById(conn, versionId);
        if (!version || version.reportId !== reportId) throw notFoundError("Version not found");
      }

      const result = await visualReportService.saveVisualDefinition(conn, {
        reportId,
        visualDef,
        versionId,
      });
      await conn.commit();
      res.json({
        versionId: result.versionId,
        sqlHash: result.sqlHash,
        sql: result.sql,
      });
    } finally {
      await conn.close();
    }
  })
);

// ---------- Get: retrieve the visual definition from a version ----------

router.get(
  "/versions/:versionId/visual",
  asyncHandler(async (req: Request, res: Response) => {
    const versionId = parseInt(String(req.params.versionId));
    if (isNaN(versionId)) throw validationError("Invalid version ID");

    const conn = await getConnection();
    try {
      const version = await reportVersionRepo.findById(conn, versionId);
      if (!version) throw notFoundError("Version not found");

      let visualDef = null;
      if (version.visualDefinitionJson) {
        try {
          visualDef = JSON.parse(version.visualDefinitionJson);
        } catch {
          // malformed JSON — return null
        }
      }

      res.json({
        versionId,
        reportMode: version.reportMode,
        sqlMode: version.sqlMode,
        sqlText: version.sqlText,
        visualDef,
      });
    } finally {
      await conn.close();
    }
  })
);

export default router;
