import { Router, type Request, type Response } from "express";
import { getConnection } from "../oracle/pool.js";
import * as roleRepo from "../repositories/roleRepo.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const router = Router();

router.use(authenticate, authorize("role.manage"));

router.get("/", asyncHandler(async (_req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const roles = await roleRepo.listRoles(conn);
    res.json(roles);
  } finally {
    await conn.close();
  }
}));

router.get("/permissions", asyncHandler(async (_req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const permissions = await roleRepo.listAllPermissions(conn);
    res.json(permissions);
  } finally {
    await conn.close();
  }
}));

router.get("/:roleId", asyncHandler(async (req: Request, res: Response) => {
  const roleId = parseInt(String(req.params.roleId));
  if (isNaN(roleId)) {
    res.status(400).json({ error: { code: "INVALID_INPUT", message: "Invalid role ID" } });
    return;
  }

  const conn = await getConnection();
  try {
    const role = await roleRepo.getRoleWithPermissions(conn, roleId);
    if (!role) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "Role not found" } });
      return;
    }
    res.json(role);
  } finally {
    await conn.close();
  }
}));

export default router;
