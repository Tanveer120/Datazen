import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { notFoundError, validationError, conflictError } from "../domain/errors/AppError.js";
import * as dataSourceRepo from "../repositories/dataSourceRepo.js";
import * as dataSourceService from "../services/dataSourceService.js";

const router = Router();
router.use(authenticate, authorize("datasource.manage"));

const registerSchema = z.object({
  sourceName: z.string().min(1).max(128),
  displayName: z.string().max(256).optional(),
  oracleOwner: z.string().min(1).max(128),
  oracleName: z.string().min(1).max(128),
  objectType: z.enum(["TABLE", "VIEW"]),
  description: z.string().max(512).optional(),
});

router.get("/", asyncHandler(async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.pageSize as string) || 50;
  const search = req.query.search as string | undefined;
  const isActive = req.query.isActive !== undefined ? req.query.isActive === "true" : undefined;

  const conn = await getConnection();
  try {
    const result = await dataSourceRepo.list(conn, { search, isActive }, page, pageSize);
    res.json(result);
  } finally {
    await conn.close();
  }
}));

router.get("/available", asyncHandler(async (_req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const objects = await dataSourceService.listAvailableObjects(conn);
    res.json(objects);
  } finally {
    await conn.close();
  }
}));

router.get("/:sourceId", asyncHandler(async (req: Request, res: Response) => {
  const sourceId = parseInt(String(req.params.sourceId));
  if (isNaN(sourceId)) throw validationError("Invalid data source ID");

  const conn = await getConnection();
  try {
    const source = await dataSourceRepo.findById(conn, sourceId);
    if (!source) throw notFoundError("Data source not found");
    const columns = await dataSourceRepo.getColumns(conn, sourceId);
    res.json({ ...source, columns });
  } finally {
    await conn.close();
  }
}));

router.get("/:sourceId/columns", asyncHandler(async (req: Request, res: Response) => {
  const sourceId = parseInt(String(req.params.sourceId));
  if (isNaN(sourceId)) throw validationError("Invalid data source ID");

  const conn = await getConnection();
  try {
    const columns = await dataSourceRepo.getColumns(conn, sourceId);
    res.json(columns);
  } finally {
    await conn.close();
  }
}));

router.post("/", asyncHandler(async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const result = await dataSourceService.register(conn, {
      ...parsed.data,
      createdBy: req.auth?.username,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("already exists")) throw conflictError("Data source name already exists");
    throw err;
  } finally {
    await conn.close();
  }
}));

router.post("/:sourceId/reintrospect", asyncHandler(async (req: Request, res: Response) => {
  const sourceId = parseInt(String(req.params.sourceId));
  if (isNaN(sourceId)) throw validationError("Invalid data source ID");

  const conn = await getConnection();
  try {
    const diff = await dataSourceService.reIntrospect(conn, sourceId, req.auth?.username);
    res.json(diff);
  } finally {
    await conn.close();
  }
}));

router.post("/:sourceId/deactivate", asyncHandler(async (req: Request, res: Response) => {
  const sourceId = parseInt(String(req.params.sourceId));
  if (isNaN(sourceId)) throw validationError("Invalid data source ID");

  const conn = await getConnection();
  try {
    await dataSourceService.deactivate(conn, sourceId, req.auth?.username);
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

export default router;
