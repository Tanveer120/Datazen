import { ErrorCategory, ErrorCode } from "@datazen/shared";

interface OracleErrorMapping {
  category: ErrorCategory;
  code: ErrorCode;
  message: string;
}

const ORA_MAP: Record<number, OracleErrorMapping> = {
  942: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "The requested table or view does not exist",
  },
  904: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "Invalid column identifier — check column names in your query",
  },
  918: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "Column name is duplicated in the query",
  },
  923: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "SQL syntax error — check your query",
  },
  933: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "SQL command not properly ended",
  },
  1722: {
    category: ErrorCategory.VALIDATION,
    code: ErrorCode.VALIDATION_VALUE_TYPE,
    message: "Invalid number format",
  },
  1858: {
    category: ErrorCategory.VALIDATION,
    code: ErrorCode.VALIDATION_VALUE_TYPE,
    message: "Invalid date format",
  },
  1013: {
    category: ErrorCategory.CANCELLED,
    code: ErrorCode.ORACLE_CANCELLED,
    message: "The query was cancelled",
  },
  60: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "A deadlock was detected while processing the request",
  },
  1555: {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: "Snapshot too old — the query result may have changed",
  },
  4036: {
    category: ErrorCategory.ORACLE_CONNECTION,
    code: ErrorCode.ORACLE_CONNECTION_FAILED,
    message: "Unable to allocate memory from the connection pool",
  },
  600: {
    category: ErrorCategory.INTERNAL,
    code: ErrorCode.INTERNAL_ERROR,
    message: "An internal Oracle error occurred",
  },
  7445: {
    category: ErrorCategory.INTERNAL,
    code: ErrorCode.INTERNAL_ERROR,
    message: "An unexpected Oracle process error occurred",
  },
};

export function mapOracleError(err: unknown): {
  category: ErrorCategory;
  code: ErrorCode;
  message: string;
  oraCode?: number;
  httpStatus?: number;
} {
  const e = err as { errorNum?: number; message?: string; code?: string };

  if (e.errorNum !== undefined && ORA_MAP[e.errorNum]) {
    const mapping = ORA_MAP[e.errorNum]!;
    return { category: mapping.category, code: mapping.code, message: mapping.message, oraCode: e.errorNum };
  }

  if (e.code === "ECONNREFUSED" || e.code === "ENOTFOUND") {
    return {
      category: ErrorCategory.ORACLE_CONNECTION,
      code: ErrorCode.ORACLE_CONNECTION_FAILED,
      message: "Unable to connect to the database",
      httpStatus: 503,
    };
  }

  // Client disconnected before response could be sent
  if (e.code === "EPIPE" || e.code === "ECONNRESET") {
    return {
      category: ErrorCategory.INTERNAL,
      code: ErrorCode.INTERNAL_ERROR,
      message: "Client disconnected",
      httpStatus: 499, // Non-standard: client closed connection
    };
  }

  // Unknown Oracle error — hide internal details in production
  const isProd = process.env.NODE_ENV === "production";
  const detail = e.message || "Unknown error";
  return {
    category: ErrorCategory.ORACLE_EXECUTION,
    code: ErrorCode.ORACLE_QUERY_FAILED,
    message: isProd
      ? "An unexpected error occurred while processing the request"
      : detail.length > 200
        ? detail.substring(0, 200)
        : detail,
    oraCode: isProd ? undefined : e.errorNum,
  };
}
