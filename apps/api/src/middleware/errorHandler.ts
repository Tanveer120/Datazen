import type { Request, Response, NextFunction } from "express";
import { AppError } from "../domain/errors/AppError.js";
import { mapOracleError } from "../oracle/errorMapper.js";
import { logger } from "../config/logger.js";

export function errorHandler(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    const body = {
      error: {
        category: err.category,
        code: err.code,
        message: err.message,
        details: err.details.length > 0 ? err.details : undefined,
      },
    };

    if (err.httpStatus >= 500) {
      logger.error({ code: err.code, cause: err.cause }, `[AppError] ${err.message}`);
    }

    res.status(err.httpStatus).json(body);
    return;
  }

  const mapped = mapOracleError(err);
  logger.error(
    {
      code: mapped.code,
      oraCode: mapped.oraCode,
      originalMessage: err.message,
    },
    `[OracleError] ${mapped.message}`
  );

  const httpStatus = mapped.httpStatus ?? 500;

  res.status(httpStatus).json({
    error: {
      category: mapped.category,
      code: mapped.code,
      message: mapped.message,
    },
  });
}
