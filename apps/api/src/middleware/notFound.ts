import type { Request, Response } from "express";

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    error: {
      category: "NOT_FOUND",
      code: "ROUTE_NOT_FOUND",
      message: "The requested endpoint does not exist",
    },
  });
}
