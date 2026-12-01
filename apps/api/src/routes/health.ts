import { Router } from "express";
import { getPoolStats, getPool } from "../oracle/pool.js";

const router = Router();

router.get("/health", async (_req, res) => {
  const start = Date.now();
  let oracleStatus = "down";
  let oracleLatencyMs = 0;

  try {
    const pool = getPool();
    const conn = await pool.getConnection();
    await conn.ping();
    await conn.close();
    oracleLatencyMs = Date.now() - start;
    oracleStatus = "up";
  } catch {
    oracleLatencyMs = Date.now() - start;
    oracleStatus = "down";
  }

  const poolStats = getPoolStats();
  const mem = process.memoryUsage();

  res.json({
    status: oracleStatus === "up" ? "healthy" : "degraded",
    version: process.env.npm_package_version ?? "0.1.0",
    uptimeSec: Math.floor(process.uptime()),
    oracle: {
      status: oracleStatus,
      latencyMs: oracleLatencyMs,
    },
    pool: poolStats,
    memory: {
      rssMB: Math.round(mem.rss / 1024 / 1024),
      heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024),
    },
  });
});

router.get("/ready", async (_req, res) => {
  try {
    const pool = getPool();
    const conn = await pool.getConnection();
    await conn.ping();
    await conn.close();
    res.json({ status: "ready" });
  } catch {
    res.status(503).json({ status: "not ready" });
  }
});

export default router;
