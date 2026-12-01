import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_NAME: z.string().default("DataZen"),
  APP_TIMEZONE: z.string().default("Asia/Kolkata"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  LOG_DIR: z.string().default("./logs"),
  LOG_SQL: z.coerce.boolean().default(false),

  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default("0.0.0.0"),
  FRONTEND_URL: z.string().url().default("http://localhost:5173"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  TRUST_PROXY: z.coerce.boolean().default(false),
  SERVE_STATIC: z.coerce.boolean().default(false),
  STATIC_DIR: z.string().default("../web/dist"),
  SHUTDOWN_GRACE_MS: z.coerce.number().int().min(1000).default(20000),

  ORACLE_HOST: z.string().default("localhost"),
  ORACLE_PORT: z.coerce.number().int().default(1521),
  ORACLE_SERVICE: z.string().default("XEPDB1"),
  ORACLE_USER: z.string().min(1),
  ORACLE_PASSWORD: z.string().min(1),
  ORACLE_CLIENT_MODE: z.enum(["thin", "thick"]).default("thin"),
  ORACLE_POOL_MIN: z.coerce.number().int().min(0).default(2),
  ORACLE_POOL_MAX: z.coerce.number().int().min(1).default(20),
  ORACLE_POOL_INCREMENT: z.coerce.number().int().min(1).default(1),
  ORACLE_POOL_TIMEOUT: z.coerce.number().int().default(120),
  ORACLE_QUEUE_TIMEOUT_MS: z.coerce.number().int().default(15000),
  ORACLE_PING_INTERVAL: z.coerce.number().int().default(60),
  ORACLE_STMT_CACHE_SIZE: z.coerce.number().int().default(40),
  ORACLE_FETCH_ARRAY_SIZE: z.coerce.number().int().default(200),
  ORACLE_METADATA_RESERVE: z.coerce.number().int().default(5),

  JWT_SECRET: z.string().min(64),
  JWT_REFRESH_SECRET: z.string().min(64),
  JWT_EXPIRES_MINUTES: z.coerce.number().int().default(15),
  JWT_ACCESS_TTL_SEC: z.coerce.number().int().default(900),
  REFRESH_TTL_SEC: z.coerce.number().int().default(28800),
  REFRESH_ABSOLUTE_TTL_SEC: z.coerce.number().int().default(43200),
  PASSWORD_MIN_LENGTH: z.coerce.number().int().default(12),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().default(15),
  DOWNLOAD_TOKEN_SECRET: z.string().min(64),
  DOWNLOAD_TOKEN_TTL_SEC: z.coerce.number().int().default(60),

  DEFAULT_PAGE_SIZE: z.coerce.number().int().default(50),
  MAX_PAGE_SIZE: z.coerce.number().int().default(500),
  MAX_ROWS_GRID: z.coerce.number().int().default(10000),
  MAX_ROWS_EXPORT: z.coerce.number().int().default(500000),
  QUERY_TIMEOUT_SEC: z.coerce.number().int().default(120),
  EXPORT_TIMEOUT_SEC: z.coerce.number().int().default(900),
  MAX_CONCURRENT_EXECUTIONS: z.coerce.number().int().default(10),
  MAX_CONCURRENT_EXECUTIONS_PER_USER: z.coerce.number().int().default(2),
  MAX_CONCURRENT_EXPORTS: z.coerce.number().int().default(3),
  MAX_OUTPUT_COLUMNS: z.coerce.number().int().default(60),
  MAX_FILTER_NODES: z.coerce.number().int().default(100),
  MAX_FILTER_DEPTH: z.coerce.number().int().default(5),
  MAX_INLINE_IN_VALUES: z.coerce.number().int().default(1000),
  MAX_LARGE_INPUT_VALUES: z.coerce.number().int().default(50000),
  MAX_INPUT_FILE_MB: z.coerce.number().int().default(5),
  MAX_PENDING_INPUT_MEMORY_MB: z.coerce.number().int().default(128),
  PENDING_INPUT_TTL_MIN: z.coerce.number().int().default(30),
  SLOW_EXECUTION_MS: z.coerce.number().int().default(10000),
  CLOB_PREVIEW_CHARS: z.coerce.number().int().default(500),
  AUDIT_FILES_DIR: z.string().default("./audit_files"),

  RATE_LIMIT_GLOBAL_PER_MIN: z.coerce.number().int().default(600),
  RATE_LIMIT_LOGIN_PER_5MIN: z.coerce.number().int().default(20),
  RATE_LIMIT_EXECUTE_PER_MIN: z.coerce.number().int().default(60),
  RATE_LIMIT_EXPORT_PER_MIN: z.coerce.number().int().default(10),
  RATE_LIMIT_DESCRIBE_PER_MIN: z.coerce.number().int().default(30),
  RATE_LIMIT_INPUT_PER_HOUR: z.coerce.number().int().default(20),
});

function parseEnv() {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    console.error("\n❌ Invalid environment configuration:\n");
    const fieldErrors = result.error.flatten().fieldErrors;
    for (const [field, messages] of Object.entries(fieldErrors)) {
      console.error(`  ${field}: ${messages?.join(", ")}`);
    }
    console.error("\nSet these in .env or environment. See .env.example for reference.\n");
    process.exit(1);
  }
  const env = result.data;

  if (env.ORACLE_POOL_MAX <= env.ORACLE_METADATA_RESERVE) {
    console.error(
      "\n❌ ORACLE_POOL_MAX must be greater than ORACLE_METADATA_RESERVE\n"
    );
    process.exit(1);
  }
  if (env.MAX_ROWS_EXPORT > 1_000_000) {
    console.error("\n❌ MAX_ROWS_EXPORT must not exceed 1,000,000\n");
    process.exit(1);
  }
  if (
    env.NODE_ENV === "production" &&
    (env.JWT_SECRET.toLowerCase().includes("development") ||
      env.JWT_REFRESH_SECRET.toLowerCase().includes("development") ||
      env.DOWNLOAD_TOKEN_SECRET.toLowerCase().includes("development"))
  ) {
    console.error(
      "\n❌ Refusing to start in production with a development placeholder secret. " +
        "Set strong unique secrets for JWT_SECRET, JWT_REFRESH_SECRET, and DOWNLOAD_TOKEN_SECRET.\n"
    );
    process.exit(1);
  }

  return env;
}

export const env = parseEnv();
export type Env = z.infer<typeof envSchema>;
