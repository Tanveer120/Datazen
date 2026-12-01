import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import * as userRepo from "../repositories/userRepo.js";
import * as roleRepo from "../repositories/roleRepo.js";
import { LocalAuthProvider } from "../services/auth/index.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { notFoundError, conflictError, validationError } from "../domain/errors/AppError.js";
import { env } from "../config/env.js";

const router = Router();

const passwordRule = z
  .string()
  .min(env.PASSWORD_MIN_LENGTH, `Password must be at least ${env.PASSWORD_MIN_LENGTH} characters`)
  .max(255)
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one digit")
  .regex(/[^A-Za-z0-9]/, "Password must contain at least one special character");

const createUserSchema = z.object({
  username: z.string().min(1).max(64),
  displayName: z.string().max(128).optional(),
  email: z.string().email().max(255).optional(),
  password: passwordRule,
  roleIds: z.array(z.number().int().positive()).optional(),
});

const updateUserSchema = z.object({
  displayName: z.string().max(128).optional(),
  email: z.string().email().max(255).optional(),
  isActive: z.boolean().optional(),
});

const setPasswordSchema = z.object({
  password: passwordRule,
});

router.use(authenticate, authorize("user.manage"));

router.get("/", asyncHandler(async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.pageSize as string) || 50;
  const search = req.query.search as string | undefined;
  const isActive = req.query.isActive !== undefined ? req.query.isActive === "true" : undefined;

  const conn = await getConnection();
  try {
    const result = await userRepo.list(conn, { search, isActive }, page, pageSize);
    // Enrich each user with their roles
    const usersWithRoles = await Promise.all(
      result.users.map(async (u) => {
        const roles = await roleRepo.getUserRoles(conn, u.userId);
        return { ...u, roles, passwordHash: undefined };
      })
    );
    res.json({ ...result, users: usersWithRoles });
  } finally {
    await conn.close();
  }
}));

router.get("/:userId", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const conn = await getConnection();
  try {
    const user = await userRepo.findById(conn, userId);
    if (!user) throw notFoundError("User not found");

    const roles = await roleRepo.getUserRoles(conn, userId);
    const permissions = await roleRepo.getEffectivePermissions(conn, userId);

    res.json({ ...user, roles, permissions });
  } finally {
    await conn.close();
  }
}));

router.post("/", asyncHandler(async (req: Request, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const existing = await userRepo.findByUsername(conn, parsed.data.username);
    if (existing) throw conflictError("Username already exists");

    const passwordHash = await LocalAuthProvider.hashPassword(parsed.data.password);
    const userId = await userRepo.insert(conn, {
      username: parsed.data.username,
      displayName: parsed.data.displayName,
      email: parsed.data.email,
      passwordHash,
      authProvider: "LOCAL",
      createdBy: req.auth?.username,
    });

    if (parsed.data.roleIds?.length) {
      await roleRepo.replaceUserRoles(conn, userId, parsed.data.roleIds, req.auth?.username);
    }

    await conn.commit();
    res.status(201).json({ userId });
  } finally {
    await conn.close();
  }
}));

router.patch("/:userId", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const user = await userRepo.findById(conn, userId);
    if (!user) throw notFoundError("User not found");

    await userRepo.update(conn, userId, parsed.data, req.auth?.username);
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.post("/:userId/set-password", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const parsed = setPasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const user = await userRepo.findById(conn, userId);
    if (!user) throw notFoundError("User not found");

    const passwordHash = await LocalAuthProvider.hashPassword(parsed.data.password);
    await userRepo.setPasswordHash(conn, userId, passwordHash);
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.post("/:userId/deactivate", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const conn = await getConnection();
  try {
    await userRepo.update(conn, userId, { isActive: false }, req.auth?.username);
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.post("/:userId/activate", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const conn = await getConnection();
  try {
    await userRepo.update(conn, userId, { isActive: true }, req.auth?.username);
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.get("/:userId/roles", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const conn = await getConnection();
  try {
    const roles = await roleRepo.getUserRoles(conn, userId);
    res.json(roles);
  } finally {
    await conn.close();
  }
}));

router.put("/:userId/roles", asyncHandler(async (req: Request, res: Response) => {
  const userId = parseInt(String(req.params.userId));
  if (isNaN(userId)) throw validationError("Invalid user ID");

  const { roleIds } = req.body as { roleIds: number[] };
  if (!Array.isArray(roleIds)) throw validationError("roleIds must be an array");

  const conn = await getConnection();
  try {
    const user = await userRepo.findById(conn, userId);
    if (!user) throw notFoundError("User not found");

    await roleRepo.replaceUserRoles(conn, userId, roleIds, req.auth?.username);
    await conn.commit();
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

export default router;
