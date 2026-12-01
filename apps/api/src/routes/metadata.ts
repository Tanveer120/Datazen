import { Router, type Request, type Response } from "express";
import { getConnection } from "../oracle/pool.js";
import { authenticate } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import * as reportFilterFieldRepo from "../repositories/reportFilterFieldRepo.js";

const router = Router();
router.use(authenticate);

router.get("/lookup-queries", asyncHandler(async (_req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const queries = await reportFilterFieldRepo.listLookupQueries(conn);
    res.json(queries);
  } finally {
    await conn.close();
  }
}));

router.get("/categories", asyncHandler(async (_req: Request, res: Response) => {
  const conn = await getConnection();
  try {
    const result = await conn.execute(
      `SELECT CATEGORY_ID, CATEGORY_CODE, CATEGORY_NAME, DESCRIPTION, DISPLAY_ORDER
       FROM REPORT_CATEGORIES WHERE IS_ACTIVE = 'Y' ORDER BY DISPLAY_ORDER`
    );
    res.json(result.rows ?? []);
  } finally {
    await conn.close();
  }
}));

export default router;
