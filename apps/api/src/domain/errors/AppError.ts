import { ErrorCategory, ErrorCode } from "@datazen/shared";

export class AppError extends Error {
  readonly category: ErrorCategory;
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly details: ErrorDetail[];
  readonly cause?: Error;

  constructor(opts: {
    category: ErrorCategory;
    code: ErrorCode;
    httpStatus: number;
    message: string;
    details?: ErrorDetail[];
    cause?: Error;
  }) {
    super(opts.message);
    this.name = "AppError";
    this.category = opts.category;
    this.code = opts.code;
    this.httpStatus = opts.httpStatus;
    this.details = opts.details ?? [];
    this.cause = opts.cause;
  }

  toJSON() {
    return {
      error: {
        category: this.category,
        code: this.code,
        message: this.message,
        details: this.details.length > 0 ? this.details : undefined,
      },
    };
  }
}

export interface ErrorDetail {
  path?: string[];
  message: string;
  code?: string;
}

export function validationError(
  message: string,
  details?: ErrorDetail[]
): AppError {
  return new AppError({
    category: ErrorCategory.VALIDATION,
    code: ErrorCode.VALIDATION_BODY,
    httpStatus: 400,
    message,
    details,
  });
}

export function authzError(
  message = "You do not have permission to perform this action"
): AppError {
  return new AppError({
    category: ErrorCategory.AUTHZ,
    code: ErrorCode.AUTHZ_PERMISSION_DENIED,
    httpStatus: 403,
    message,
  });
}

export function limitError(
  message: string,
  code: ErrorCode = ErrorCode.LIMIT_PAGE_SIZE
): AppError {
  return new AppError({
    category: ErrorCategory.LIMIT,
    code,
    httpStatus: 422,
    message,
  });
}

export function internalError(
  message = "An internal error occurred",
  cause?: Error
): AppError {
  return new AppError({
    category: ErrorCategory.INTERNAL,
    code: ErrorCode.INTERNAL_ERROR,
    httpStatus: 500,
    message,
    cause,
  });
}

export function notFoundError(
  message = "Resource not found",
  resource?: "USER" | "REPORT" | "VERSION" | "TEMPLATE" | "EXECUTION" | "DATA_SOURCE"
): AppError {
  const resourceToCode: Record<string, ErrorCode> = {
    USER: ErrorCode.NOT_FOUND_USER,
    REPORT: ErrorCode.NOT_FOUND_REPORT,
    VERSION: ErrorCode.NOT_FOUND_VERSION,
    TEMPLATE: ErrorCode.NOT_FOUND_TEMPLATE,
    EXECUTION: ErrorCode.NOT_FOUND_EXECUTION,
    DATA_SOURCE: ErrorCode.NOT_FOUND_DATA_SOURCE,
  };
  const inferred = resource
    ? (resourceToCode[resource] ?? ErrorCode.NOT_FOUND_REPORT)
    : message.toUpperCase().includes("USER")
      ? ErrorCode.NOT_FOUND_USER
      : message.toUpperCase().includes("REPORT")
        ? ErrorCode.NOT_FOUND_REPORT
        : message.toUpperCase().includes("VERSION")
          ? ErrorCode.NOT_FOUND_VERSION
          : message.toUpperCase().includes("TEMPLATE")
            ? ErrorCode.NOT_FOUND_TEMPLATE
            : message.toUpperCase().includes("EXECUTION")
              ? ErrorCode.NOT_FOUND_EXECUTION
              : message.toUpperCase().includes("DATA SOURCE")
                ? ErrorCode.NOT_FOUND_DATA_SOURCE
                : ErrorCode.NOT_FOUND_REPORT;

  return new AppError({
    category: ErrorCategory.NOT_FOUND,
    code: inferred,
    httpStatus: 404,
    message,
  });
}

export function unauthorizedError(
  message = "Authentication required"
): AppError {
  return new AppError({
    category: ErrorCategory.AUTH,
    code: ErrorCode.AUTH_TOKEN_INVALID,
    httpStatus: 401,
    message,
  });
}

export function conflictError(
  message: string,
  code: ErrorCode = ErrorCode.CONFLICT_USERNAME
): AppError {
  return new AppError({
    category: ErrorCategory.CONFLICT,
    code,
    httpStatus: 409,
    message,
  });
}
