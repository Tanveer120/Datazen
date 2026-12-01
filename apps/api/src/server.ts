import { createApp } from "./app.js";
import { initPool, closePool } from "./oracle/pool.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";

const PORT = env.PORT;
const HOST = env.HOST;
const GRACE_MS = env.SHUTDOWN_GRACE_MS;

async function main() {
  logger.info(`Starting in ${env.NODE_ENV} mode...`);

  await initPool();
  logger.info("Oracle pool initialized");

  const app = createApp();

  // Configure HTTP server with 2MB maxHeaderSize to support large request headers (preventing HTTP 431)
  const server = app.listen({ port: PORT, host: HOST, maxHeaderSize: 2 * 1024 * 1024 }, () => {
    logger.info(`Listening on http://${HOST}:${PORT}`);
    logger.info(`Health: http://${HOST}:${PORT}/health`);
    logger.info(`Ready:  http://${HOST}:${PORT}/ready`);
  });

  let shuttingDown = false;

  async function shutdown(signal: string) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`${signal} received, shutting down...`);

    server.close(async () => {
      logger.info("HTTP server closed");
      await closePool(10);
      logger.info("Oracle pool closed");
      process.exit(0);
    });

    setTimeout(() => {
      logger.error("Grace timeout exceeded, forcing exit");
      process.exit(1);
    }, GRACE_MS).unref();
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    logger.error({ reason }, "Unhandled rejection");
  });

  process.on("uncaughtException", (err) => {
    logger.error({ err }, "Uncaught exception");
    shutdown("uncaughtException");
  });
}

main().catch((err) => {
  logger.error({ err }, "Fatal startup error");
  process.exit(1);
});