/**
 * Template Routes
 *
 * CRUD for report templates + favorites.
 * Mounted at /api/reports.
 */

import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import { authenticate } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validationError } from "../domain/errors/AppError.js";
import * as templateService from "../services/templateService.js";

const router = Router();
router.use(authenticate);

// ---------- Zod schemas ----------

const createTemplateSchema = z.object({
  templateName: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  filterTree: z.unknown().optional(),
  sorts: z.array(z.object({ alias: z.string(), direction: z.enum(["ASC", "DESC"]) })).optional(),
  selectedColumns: z.array(z.string()).optional(),
});

const updateTemplateSchema = z.object({
  templateName: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  filterTree: z.unknown().optional(),
  sorts: z.array(z.object({ alias: z.string(), direction: z.enum(["ASC", "DESC"]) })).optional(),
  selectedColumns: z.array(z.string()).optional(),
});

// ---------- List all user templates ----------

router.get("/templates", asyncHandler(async (req: Request, res: Response) => {
  const userId = req.auth!.userId;
  const page = Math.max(1, parseInt(String(req.query.page ?? "1")));
  const pageSize = Math.min(100, Math.max(1, parseInt(String(req.query.pageSize ?? "50"))));

  const conn = await getConnection();
  try {
    const result = await templateService.listUserTemplates(conn, userId, page, pageSize);
    res.json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- List templates for a specific report ----------

router.get("/:reportId/templates", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");
  const userId = req.auth!.userId;

  const conn = await getConnection();
  try {
    const templates = await templateService.listTemplatesForReport(conn, reportId, userId);
    res.json({ templates });
  } finally {
    await conn.close();
  }
}));

// ---------- Get single template with compatibility check ----------

router.get("/templates/:templateId", asyncHandler(async (req: Request, res: Response) => {
  const templateId = parseInt(String(req.params.templateId));
  if (isNaN(templateId)) throw validationError("Invalid template ID");
  const userId = req.auth!.userId;

  const conn = await getConnection();
  try {
    const { template, compatibility } = await templateService.getTemplate(conn, templateId, userId);
    res.json({ template, compatibility });
  } finally {
    await conn.close();
  }
}));

// ---------- Create template ----------

router.post("/:reportId/templates", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = createTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const userId = req.auth!.userId;
  const conn = await getConnection();
  try {
    const result = await templateService.createTemplate(conn, {
      reportId,
      userId,
      templateName: parsed.data.templateName,
      description: parsed.data.description,
      parameters: parsed.data.parameters,
      filterTree: parsed.data.filterTree,
      sorts: parsed.data.sorts,
      selectedColumns: parsed.data.selectedColumns,
    }, {
      requestId: req.headers["x-request-id"] as string,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });

    await conn.commit();
    res.status(201).json(result);
  } finally {
    await conn.close();
  }
}));

router.patch("/templates/:templateId", asyncHandler(async (req: Request, res: Response) => {
  const templateId = parseInt(String(req.params.templateId));
  if (isNaN(templateId)) throw validationError("Invalid template ID");

  const parsed = updateTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const userId = req.auth!.userId;
  const conn = await getConnection();
  try {
    await templateService.updateTemplate(conn, templateId, userId, parsed.data, {
      requestId: req.headers["x-request-id"] as string,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    await conn.commit();
    res.json({ ok: true });
  } finally {
    await conn.close();
  }
}));

// ---------- Delete template ----------

router.delete("/templates/:templateId", asyncHandler(async (req: Request, res: Response) => {
  const templateId = parseInt(String(req.params.templateId));
  if (isNaN(templateId)) throw validationError("Invalid template ID");

  const userId = req.auth!.userId;
  const conn = await getConnection();
  try {
    await templateService.deleteTemplate(conn, templateId, userId, {
      requestId: req.headers["x-request-id"] as string,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    await conn.commit();
    res.json({ ok: true });
  } finally {
    await conn.close();
  }
}));

// ---------- Duplicate template ----------

router.post("/templates/:templateId/duplicate", asyncHandler(async (req: Request, res: Response) => {
  const templateId = parseInt(String(req.params.templateId));
  if (isNaN(templateId)) throw validationError("Invalid template ID");

  const userId = req.auth!.userId;
  const newName = req.body?.templateName as string | undefined;

  const conn = await getConnection();
  try {
    const result = await templateService.duplicateTemplate(conn, templateId, userId, newName, {
      requestId: req.headers["x-request-id"] as string,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });
    await conn.commit();
    res.status(201).json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- Favorites ----------

router.post("/:reportId/favorite", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const result = await templateService.toggleFavorite(conn, reportId, req.auth!.userId);
    await conn.commit();
    res.json(result);
  } finally {
    await conn.close();
  }
}));

router.get("/favorites", asyncHandler(async (req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const favorites = await templateService.listFavorites(conn, req.auth!.userId);
    res.json({ favorites });
  } finally {
    await conn.close();
  }
}));

export default router;
