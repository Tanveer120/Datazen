import pino from "pino";

const redactionPaths = [
  "req.headers.authorization",
  "req.headers.cookie",
  "*.password",
  "*.passwordHash",
  "*.accessToken",
  "*.refreshToken",
  "binds.*",
];

const loggerOptions: pino.LoggerOptions = {
  level: process.env.LOG_LEVEL ?? "info",
  base: {
    service: process.env.APP_NAME ?? "datazen",
    hostname: undefined,
  },
  redact: {
    paths: redactionPaths,
    censor: "[REDACTED]",
  },
  timestamp: undefined,
};

let _logger: pino.Logger | null = null;

export function getLogger(): pino.Logger {
  if (!_logger) {
    _logger = pino(loggerOptions);
  }
  return _logger;
}

export const logger = {
  info: (...args: Parameters<pino.Logger["info"]>) => getLogger().info(...args),
  warn: (...args: Parameters<pino.Logger["warn"]>) => getLogger().warn(...args),
  error: (...args: Parameters<pino.Logger["error"]>) => getLogger().error(...args),
  debug: (...args: Parameters<pino.Logger["debug"]>) => getLogger().debug(...args),
  fatal: (...args: Parameters<pino.Logger["fatal"]>) => getLogger().fatal(...args),
  trace: (...args: Parameters<pino.Logger["trace"]>) => getLogger().trace(...args),
} as const;
