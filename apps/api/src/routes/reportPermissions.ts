import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validationError } from "../domain/errors/AppError.js";
import * as reportPermissionRepo from "../repositories/reportPermissionRepo.js";
import * as roleRepo from "../repositories/roleRepo.js";

const router = Router({ mergeParams: true });
router.use(authenticate);

// Any authenticated user can inspect their own effective grants for a report
router.get("/effective/:reportId", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const userRoles = await roleRepo.getUserRoles(conn, req.auth!.userId);
    const roleIds = userRoles.map((r) => r.roleId);
    const grants = await reportPermissionRepo.getEffectiveGrantsForUser(
      conn,
      reportId,
      req.auth!.userId,
      roleIds
    );
    res.json(grants);
  } finally {
    await conn.close();
  }
}));

router.use(authorize("report.permission.manage"));

const grantSchema = z.object({
  grants: z.array(z.object({
    granteeType: z.enum(["ROLE", "USER"]),
    granteeId: z.number().int().positive(),
    canRun: z.boolean().optional(),
    canExport: z.boolean().optional(),
    canEdit: z.boolean().optional(),
  })),
});

const restrictionSchema = z.object({
  restrictions: z.array(z.object({
    columnKey: z.string().min(1).max(128),
    granteeType: z.enum(["ROLE", "USER"]),
    granteeId: z.number().int().positive(),
    isHidden: z.boolean().optional(),
  })),
});

router.get("/:reportId/permissions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const permissions = await reportPermissionRepo.listByReportId(conn, reportId);
    res.json(permissions);
  } finally {
    await conn.close();
  }
}));

router.put("/:reportId/permissions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = grantSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    await reportPermissionRepo.replaceByReportId(
      conn,
      reportId,
      parsed.data.grants,
      req.auth?.username
    );
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.get("/:reportId/column-restrictions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const restrictions = await reportPermissionRepo.listColumnRestrictions(conn, reportId);
    res.json(restrictions);
  } finally {
    await conn.close();
  }
}));

router.put("/:reportId/column-restrictions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = restrictionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    await reportPermissionRepo.replaceColumnRestrictions(
      conn,
      reportId,
      parsed.data.restrictions,
      req.auth?.username
    );
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

export default router;
