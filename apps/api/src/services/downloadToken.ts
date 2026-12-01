/**
 * Download Token Service
 *
 * JWT-signed, single-use, time-limited tokens for export downloads.
 * The token payload encodes: reportId, versionId, userId, query parameters.
 * After use the token's jti is recorded in memory until expiry to prevent replay.
 */

import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export interface ExportTokenPayload {
  reportId: number;
  versionId: number;
  userId: number;
  username?: string;
  parameters?: Record<string, unknown>;
  filterTree?: unknown;
  sorts?: unknown;
  selectedColumns?: string[];
  replaceAuditFiles?: {
    inputFileName: string;
    outputFileName: string;
    dateFolder: string;
  };
}

// Track consumed token IDs until their expiration to enforce single-use
const consumedJtis = new Map<string, number>();

setInterval(() => {
  const now = Date.now();
  for (const [jti, expiresAt] of consumedJtis) {
    if (now > expiresAt) consumedJtis.delete(jti);
  }
}, 5 * 60 * 1000).unref();

/**
 * Generate a signed download token.
 * Returns a compact URL-safe JWT string.
 */
export function generateDownloadToken(payload: ExportTokenPayload): string {
  return jwt.sign({ data: payload }, env.DOWNLOAD_TOKEN_SECRET, {
    expiresIn: env.DOWNLOAD_TOKEN_TTL_SEC,
    jwtid: randomUUID(),
  });
}

/**
 * Validate and consume a download token.
 * Returns the payload if valid, null if invalid/expired/used.
 * The token is consumed (single-use).
 */
export function consumeDownloadToken(token: string): ExportTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.DOWNLOAD_TOKEN_SECRET) as {
      data: ExportTokenPayload;
      jti?: string;
      exp?: number;
    };

    if (decoded.jti) {
      if (consumedJtis.has(decoded.jti)) return null;
      const expiresAt = (decoded.exp ?? 0) * 1000 || Date.now() + env.DOWNLOAD_TOKEN_TTL_SEC * 1000;
      consumedJtis.set(decoded.jti, expiresAt);
    }

    return decoded.data ?? null;
  } catch {
    return null;
  }
}
