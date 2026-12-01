import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { getConnection } from "../oracle/pool.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { validationError, conflictError, notFoundError, limitError } from "../domain/errors/AppError.js";
import * as reportRepo from "../repositories/reportRepo.js";
import * as reportVersionRepo from "../repositories/reportVersionRepo.js";
import * as reportService from "../services/reportService.js";
import * as sqlReportService from "../services/sqlReportService.js";
import { describeQuery, checkDescribeRateLimit } from "../services/describeService.js";
import { buildBaseQuery, buildPreviewQuery } from "../domain/compiler/baseQuery.js";
import { assertNoLiterals } from "../domain/compiler/assertions.js";
import * as reportColumnRepo from "../repositories/reportColumnRepo.js";
import * as executionService from "../services/executionService.js";
import * as executionRepo from "../repositories/executionRepo.js";
import { parseInputText, coerceValue } from "../oracle/gtt.js";
import { initSemaphores } from "../services/semaphore.js";
import { generateDownloadToken } from "../services/downloadToken.js";
import { env } from "../config/env.js";

const router = Router();
router.use(authenticate);

// Initialize concurrency semaphores
initSemaphores(env.MAX_CONCURRENT_EXECUTIONS, env.MAX_CONCURRENT_EXECUTIONS_PER_USER);

const createReportSchema = z.object({
  reportName: z.string().min(1).max(128),
  reportCode: z.string().min(1).max(64),
  description: z.string().max(512).optional(),
  categoryId: z.number().int().positive().optional(),
  reportMode: z.enum(["VISUAL", "SQL"]),
});

const updateReportSchema = z.object({
  reportName: z.string().min(1).max(128).optional(),
  description: z.string().max(512).optional(),
  categoryId: z.number().int().positive().nullable().optional(),
});

const updateDefinitionSchema = z.object({
  columns: z.array(z.object({
    columnKey: z.string().min(1).max(128),
    resultAlias: z.string().min(1).max(64),
    sourceExpression: z.string().min(1).max(512),
    displayLabel: z.string().min(1).max(128),
    dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
    formatMask: z.string().max(128).optional(),
    isSelectable: z.boolean().optional(),
    isDefaultOutput: z.boolean().optional(),
    isSortable: z.boolean().optional(),
    isSensitive: z.boolean().optional(),
    displayOrder: z.number().int(),
  })).optional(),
  filterFields: z.array(z.object({
    fieldKey: z.string().min(1).max(128),
    displayLabel: z.string().min(1).max(128),
    expression: z.string().min(1).max(512),
    dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
    isCaseInsensitive: z.boolean().optional(),
    isLargeInputEnabled: z.boolean().optional(),
    valueSource: z.enum(["STATIC", "LOOKUP", "NONE"]).optional(),
    staticValuesJson: z.string().optional(),
    lookupQueryId: z.number().int().positive().optional(),
    displayOrder: z.number().int(),
    operators: z.array(z.string()).optional(),
  })).optional(),
  parameters: z.array(z.object({
    paramName: z.string().min(1).max(64),
    displayLabel: z.string().min(1).max(128),
    dataxDataType: z.enum(["TEXT", "NUMBER", "DATE", "CLOB"]),
    isRequired: z.boolean().optional(),
    isMultiValue: z.boolean().optional(),
    defaultExpression: z.string().max(128).optional(),
    defaultValue: z.string().max(4000).optional(),
    uiControl: z.enum(["DATE", "NUMBER", "TEXT", "SELECT"]).optional(),
    validationRulesJson: z.string().optional(),
    isSensitive: z.boolean().optional(),
    displayOrder: z.number().int(),
  })).optional(),
  sqlText: z.string().optional(),
  adminBaseFilterJson: z.string().optional(),
  visualDefinitionJson: z.string().optional(),
  defaultSortJson: z.string().optional(),
  rowLimit: z.number().int().positive().optional(),
  timeoutSeconds: z.number().int().positive().optional(),
});

const transitionSchema = z.object({
  targetStatus: z.enum(["TESTING", "PUBLISHED", "SUPERSEDED", "ARCHIVED"]),
});

router.get("/", asyncHandler(async (req: Request, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.pageSize as string) || 50;
  const search = req.query.search as string | undefined;
  const categoryId = req.query.categoryId ? parseInt(req.query.categoryId as string) : undefined;
  const isArchived = req.query.isArchived !== undefined ? req.query.isArchived === "true" : undefined;

  // Users without report.create only see PUBLISHED, non-archived reports
  const canCreate = (req.auth?.permissions ?? []).includes("report.create");
  const publishedOnly = !canCreate;

  const conn = await getConnection();
  try {
    const result = await reportRepo.listWithDetails(conn, { search, categoryId, isArchived, publishedOnly }, page, pageSize);
    res.json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- Runner (user-facing) endpoints ----------

const filterConditionSchema = z.object({
  type: z.literal("condition"),
  fieldKey: z.string().min(1).max(128),
  operator: z.string().min(1).max(64),
  value: z.unknown().optional(),
  value2: z.unknown().optional(),
});

const filterGroupSchema: z.ZodType = z.lazy(() =>
  z.object({
    type: z.literal("group"),
    logic: z.enum(["AND", "OR"]),
    children: z.array(z.union([filterConditionSchema, filterGroupSchema])),
  })
);

const sortSchema = z.object({
  alias: z.string().min(1).max(128),
  direction: z.enum(["ASC", "DESC"]),
});

const executeSchema = z.object({
  parameters: z.record(z.string().max(64), z.unknown()).default({}),
  page: z.number().int().min(1).max(10000).default(1),
  pageSize: z.number().int().min(1).max(500).default(50),
  filterTree: filterGroupSchema.nullable().optional(),
  sorts: z.array(sortSchema).max(10).optional(),
  selectedColumns: z.array(z.string().max(128)).max(50).optional(),
});

router.get("/:reportId/run", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const definition = await executionService.getUserReportDefinition(
      conn,
      reportId,
      req.auth!.permissions
    );
    if (!definition) throw notFoundError("Report not found or not published");
    res.json(definition);
  } finally {
    await conn.close();
  }
}));

router.post("/:reportId/execute", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = executeSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const report = await reportRepo.findById(conn, reportId);
    if (!report || !report.currentVersionId) throw notFoundError("Report not found");

    const result = await executionService.executeReport(conn, {
      reportId,
      versionId: report.currentVersionId,
      userId: req.auth!.userId,
      username: req.auth!.username,
      parameters: parsed.data.parameters,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      filterTree: parsed.data.filterTree ?? undefined,
      sorts: parsed.data.sorts as { alias: string; direction: "ASC" | "DESC" }[] | undefined,
      selectedColumns: parsed.data.selectedColumns,
    });

    res.json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- Export endpoint ----------

const exportSchema = z.object({
  parameters: z.record(z.string().max(64), z.unknown()).default({}),
  filterTree: filterGroupSchema.nullable().optional(),
  sorts: z.array(sortSchema).max(10).optional(),
  selectedColumns: z.array(z.string().max(128)).max(50).optional(),
  replaceAuditFiles: z.object({
    inputFileName: z.string(),
    outputFileName: z.string(),
    dateFolder: z.string(),
  }).optional(),
});

router.post("/:reportId/export", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = exportSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const report = await reportRepo.findById(conn, reportId);
    if (!report || !report.currentVersionId) throw notFoundError("Report not found");

    const version = await reportVersionRepo.findById(conn, report.currentVersionId);
    if (!version || version.status !== "PUBLISHED") throw notFoundError("Report not published");

    // Generate a signed download token
    const token = generateDownloadToken({
      reportId,
      versionId: report.currentVersionId,
      userId: req.auth!.userId,
      username: req.auth!.username,
      parameters: parsed.data.parameters,
      filterTree: parsed.data.filterTree ?? undefined,
      sorts: parsed.data.sorts as { alias: string; direction: "ASC" | "DESC" }[] | undefined,
      selectedColumns: parsed.data.selectedColumns,
      replaceAuditFiles: parsed.data.replaceAuditFiles,
    });

    res.json({
      downloadUrl: `/api/reports/export/${token}/download`,
      expiresIn: env.DOWNLOAD_TOKEN_TTL_SEC,
      maxRows: env.MAX_ROWS_EXPORT,
    });
  } finally {
    await conn.close();
  }
}));

// ---------- Count endpoint ----------

const countSchema = z.object({
  parameters: z.record(z.string().max(64), z.unknown()).default({}),
  filterTree: filterGroupSchema.nullable().optional(),
  selectedColumns: z.array(z.string().max(128)).max(50).optional(),
});

router.post("/:reportId/count", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = countSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const report = await reportRepo.findById(conn, reportId);
    if (!report || !report.currentVersionId) throw notFoundError("Report not found");

    const result = await executionService.countReport(conn, {
      reportId,
      versionId: report.currentVersionId,
      userId: req.auth!.userId,
      parameters: parsed.data.parameters,
      filterTree: parsed.data.filterTree ?? undefined,
      selectedColumns: parsed.data.selectedColumns,
    });

    res.json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- Filter field values endpoint ----------

router.get("/:reportId/filter-fields/:fieldKey/values", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  const fieldKey = String(req.params.fieldKey);
  if (isNaN(reportId)) throw validationError("Invalid report ID");
  if (!fieldKey) throw validationError("Invalid field key");

  const searchTerm = (req.query.q as string) || "";
  const limit = Math.min(100, parseInt(req.query.limit as string) || 20);

  const conn = await getConnection();
  try {
    const report = await reportRepo.findById(conn, reportId);
    if (!report || !report.currentVersionId) throw notFoundError("Report not found");

    const version = await reportVersionRepo.findById(conn, report.currentVersionId);
    if (!version || !version.sqlText) throw notFoundError("Report SQL not found");

    // Get all filter fields for this version
    const filterFieldRepo = await import("../repositories/reportFilterFieldRepo.js");
    const filterFields = await filterFieldRepo.findByVersionId(conn, report.currentVersionId);
    const field = filterFields.find((f) => f.fieldKey === fieldKey);
    if (!field) throw notFoundError("Filter field not found");

    // Validate the stored expression is a safe column reference before interpolating
    // into a generated query. Only allows quoted identifiers, UPPER(), and whitespace.
    const SAFE_EXPRESSION = /^(UPPER\s*\(\s*)?("[A-Za-z0-9_$#]+"\s*\.\s*"[A-Za-z0-9_$#]+"\s*)(\)\s*)?$/;
    if (!SAFE_EXPRESSION.test(field.expression)) {
      throw validationError(
        "Filter field expression failed validation; contact an administrator to review report metadata"
      );
    }

    // Build a distinct values query using the filter field expression
    const columnExpr = field.isCaseInsensitive ? `UPPER(${field.expression})` : field.expression;
    let valuesQuery: string;
    const binds: Record<string, unknown> = {};

    if (searchTerm) {
      if (field.isCaseInsensitive) {
        valuesQuery = `SELECT DISTINCT ${columnExpr} AS "VAL" FROM ( ${version.sqlText} ) "DX_VF" WHERE UPPER(${columnExpr}) LIKE :dx_search ORDER BY ${columnExpr} FETCH FIRST :dx_limit ROWS ONLY`;
        binds.dx_search = `%${searchTerm.toUpperCase()}%`;
      } else {
        valuesQuery = `SELECT DISTINCT ${columnExpr} AS "VAL" FROM ( ${version.sqlText} ) "DX_VF" WHERE ${columnExpr} LIKE :dx_search ORDER BY ${columnExpr} FETCH FIRST :dx_limit ROWS ONLY`;
        binds.dx_search = `%${searchTerm}%`;
      }
    } else {
      valuesQuery = `SELECT DISTINCT ${columnExpr} AS "VAL" FROM ( ${version.sqlText} ) "DX_VF" ORDER BY ${columnExpr} FETCH FIRST :dx_limit ROWS ONLY`;
    }
    binds.dx_limit = limit;

    // Defense-in-depth: assert no dangerous SQL patterns in the generated query
    assertNoLiterals(valuesQuery);

    const result = await conn.execute(valuesQuery, binds as unknown as unknown[]);
    const values = (result.rows ?? []).map((row) => {
      const r = row as Record<string, unknown>;
      return r.VAL ?? Object.values(r)[0];
    });

    res.json({ values, hasMore: values.length >= limit });
  } finally {
    await conn.close();
  }
}));

router.get("/:reportId/executions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.pageSize as string) || 20;

  const conn = await getConnection();
  try {
    const result = await executionRepo.listByReport(conn, reportId, page, pageSize);
    res.json(result);
  } finally {
    await conn.close();
  }
}));

router.get("/:reportId", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const detail = await reportService.getReportWithVersion(conn, reportId);
    res.json(detail);
  } finally {
    await conn.close();
  }
}));

router.post("/", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const parsed = createReportSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const result = await reportService.createReport(conn, {
      ...parsed.data,
      ownerUserId: req.auth!.userId,
      createdBy: req.auth?.username,
    });
    res.status(201).json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("already exists")) throw conflictError("Report code already exists");
    throw err;
  } finally {
    await conn.close();
  }
}));

router.patch("/:reportId", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = updateReportSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    await reportService.updateReport(conn, reportId, parsed.data, req.auth?.username);
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.get("/:reportId/versions", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const conn = await getConnection();
  try {
    const versions = await reportService.listVersions(conn, reportId);
    res.json(versions);
  } finally {
    await conn.close();
  }
}));

router.get("/versions/:versionId", asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const conn = await getConnection();
  try {
    const detail = await reportService.getVersionDetail(conn, versionId);
    res.json(detail);
  } finally {
    await conn.close();
  }
}));

router.put("/versions/:versionId/definition", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const parsed = updateDefinitionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    await reportService.updateVersionDefinition(conn, versionId, parsed.data, req.auth?.username);
    res.json({ success: true });
  } finally {
    await conn.close();
  }
}));

router.post("/versions/:versionId/transition", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const parsed = transitionSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const version = await reportService.transitionVersion(conn, versionId, parsed.data.targetStatus, req.auth?.username);

    // Revalidate templates when a version is published
    if (parsed.data.targetStatus === "PUBLISHED") {
      const { revalidateTemplatesOnPublish } = await import("../services/templateService.js");
      await revalidateTemplatesOnPublish(conn, versionId);
    }

    res.json(version);
  } finally {
    await conn.close();
  }
}));

router.post("/versions/:versionId/clone", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const conn = await getConnection();
  try {
    const result = await reportService.cloneVersion(conn, versionId, req.auth?.username);
    res.status(201).json(result);
  } finally {
    await conn.close();
  }
}));

// ---------- SQL Report Mode endpoints ----------

const describeSchema = z.object({
  sql: z.string().min(1),
  filterMode: z.enum(["WRAP", "PLACEHOLDER"]).default("WRAP"),
});

router.post("/versions/:versionId/describe", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  // Rate limit check
  const rl = checkDescribeRateLimit(req.auth!.userId);
  if (!rl.allowed) {
    res.status(429).json({ error: { code: "RATE_LIMITED", message: "Describe rate limit exceeded", retryAfterMs: rl.retryAfterMs } });
    return;
  }

  const parsed = describeSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    // Verify version exists and is a draft
    const version = await reportVersionRepo.findById(conn, versionId);
    if (!version) throw notFoundError("Version not found");
    if (version.status !== "DRAFT") throw validationError("Can only describe draft versions");

    // Save the SQL to the draft
    const { sqlHash } = await sqlReportService.saveDraftSql(conn, {
      reportId: version.reportId,
      sql: parsed.data.sql,
      filterMode: parsed.data.filterMode,
      versionId,
    });

    // Run the describe using the route's existing connection
    const describeResult = await describeQuery(parsed.data.sql, conn);

    // If describe succeeded, apply results to the version
    if (describeResult.success && describeResult.columns.length > 0) {
      await sqlReportService.applyDescribeResults(conn, {
        versionId,
        columns: describeResult.columns,
        bindNames: describeResult.bindNames,
        sql: parsed.data.sql,
      });
    }

    await conn.commit();

    res.json({
      sqlHash,
      columns: describeResult.columns,
      bindNames: describeResult.bindNames,
      validation: describeResult.validation,
      wrappability: describeResult.wrappability,
      errors: describeResult.errors,
      warnings: describeResult.warnings,
      success: describeResult.success,
    });
  } finally {
    await conn.close();
  }
}));

router.post("/versions/:versionId/preview-sql", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const conn = await getConnection();
  try {
    const version = await reportVersionRepo.findById(conn, versionId);
    if (!version) throw notFoundError("Version not found");

    const sql = version.sqlText;
    if (!sql) throw validationError("No SQL defined for this version");

    const columns = await reportColumnRepo.findByVersionId(conn, versionId);
    const colAliases = columns.map((c) => c.resultAlias);

    const { sql: previewSql } = buildPreviewQuery({
      adminSql: sql,
      filterMode: (version.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
      columns: colAliases,
    });

    const bindParams: Record<string, unknown> = {};
    // Set pagination binds
    bindParams["dx_offset"] = 0;
    bindParams["dx_limit"] = 100;
    if (req.body.parameters) {
      for (const [key, val] of Object.entries(req.body.parameters as Record<string, unknown>)) {
        bindParams[key] = val;
      }
    }

    const result = await conn.execute(previewSql, bindParams as unknown as unknown[]);

    res.json({
      sql: previewSql,
      columns: result.metaData?.map((m) => ({ name: String(m.name ?? ""), dbType: String((m as Record<string, unknown>).dbTypeName ?? "") })) ?? [],
      rows: result.rows ?? [],
      rowCount: (result.rows ?? []).length,
    });
  } finally {
    await conn.close();
  }
}));

const testSchema = z.object({
  parameters: z.record(z.string(), z.unknown()).optional(),
  maxRows: z.number().int().positive().max(100).default(100),
});

router.post("/versions/:versionId/test", authorize("report.create"), asyncHandler(async (req: Request, res: Response) => {
  const versionId = parseInt(String(req.params.versionId));
  if (isNaN(versionId)) throw validationError("Invalid version ID");

  const parsed = testSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const version = await reportVersionRepo.findById(conn, versionId);
    if (!version) throw notFoundError("Version not found");

    const sql = version.sqlText;
    if (!sql) throw validationError("No SQL defined for this version");

    const columns = await reportColumnRepo.findByVersionId(conn, versionId);
    const colAliases = columns.map((c) => c.resultAlias);

    const { sql: testSql } = buildBaseQuery({
      adminSql: sql,
      filterMode: (version.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
      columns: colAliases,
      filterSql: "",
      sortSql: "",
      offset: 0,
      limit: parsed.data.maxRows,
    });

    const bindParams: Record<string, unknown> = {};
    bindParams["dx_offset"] = 0;
    bindParams["dx_limit"] = parsed.data.maxRows;
    if (parsed.data.parameters) {
      for (const [key, val] of Object.entries(parsed.data.parameters)) {
        bindParams[key] = val;
      }
    }

    const startTime = Date.now();
    const result = await conn.execute(testSql, bindParams as unknown as unknown[]);
    const elapsedMs = Date.now() - startTime;

    res.json({
      sql: testSql,
      columns: result.metaData?.map((m) => ({ name: String(m.name ?? ""), dbType: String((m as Record<string, unknown>).dbTypeName ?? "") })) ?? [],
      rows: result.rows ?? [],
      rowCount: (result.rows ?? []).length,
      elapsedMs,
      truncated: (result.rows ?? []).length >= parsed.data.maxRows,
    });
  } finally {
    await conn.close();
  }
}));

// ---------- Large input upload ----------

const uploadInputSchema = z.object({
  fieldKey: z.string().min(1).max(128),
  dataType: z.enum(["TEXT", "NUMBER", "DATE"]),
  rawValues: z.string().max(5 * 1024 * 1024), // 5MB max
});

router.post("/:reportId/inputs", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");

  const parsed = uploadInputSchema.safeParse(req.body);
  if (!parsed.success) {
    throw validationError(parsed.error.issues.map((i) => i.message).join("; "));
  }

  const conn = await getConnection();
  try {
    const report = await reportRepo.findById(conn, reportId);
    if (!report || !report.currentVersionId) throw notFoundError("Report not found");

    // Verify the filter field exists and has large input enabled
    const filterFieldRepo = await import("../repositories/reportFilterFieldRepo.js");
    const filterFields = await filterFieldRepo.findByVersionId(conn, report.currentVersionId);
    const field = filterFields.find((f) => f.fieldKey === parsed.data.fieldKey);
    if (!field) throw notFoundError("Filter field not found");
    if (!field.isLargeInputEnabled) {
      throw validationError("Large input is not enabled for this filter field");
    }

    // Parse the raw text
    const rawValues = parseInputText(parsed.data.rawValues);
    if (rawValues.length === 0) {
      throw validationError("No values provided");
    }

    const maxValues = env.MAX_LARGE_INPUT_VALUES;
    if (rawValues.length > maxValues) {
      throw limitError(`Input exceeds maximum of ${maxValues} values`);
    }

    // Use a temporary session ID for the upload
    // The actual GTT session ID is injected at execution time
    // For now, use a placeholder — the upload endpoint just validates and stores
    // The real loading happens during execution
    // However, to keep things simple, we'll use a pre-session approach:
    // store the parsed values in the response and let the client pass them back
    // during execution. This avoids the need for a separate GTT session.

    // Actually, for simplicity: we'll load values into GTT using the user's
    // execution session. But since we don't have a session yet (no execution),
    // we'll return the parsed values and let the client include them in the
    // filter tree as normal IN-list values. The compiler will detect the
    // __LARGE_INPUT__ marker and use GTT semi-join.

    // For a better UX: we can pre-validate the values here and return stats.
    const validCount = rawValues.filter((v) => coerceValue(v, parsed.data.dataType) !== null).length;

    res.json({
      totalParsed: rawValues.length,
      validCount,
      fieldKey: parsed.data.fieldKey,
      dataType: parsed.data.dataType,
    });
  } finally {
    await conn.close();
  }
}));

// ---------- Cancel execution ----------

router.post("/:reportId/execute/cancel", authorize("report.run"), asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  const executionId = parseInt(String(req.body.executionId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");
  if (isNaN(executionId)) throw validationError("Invalid execution ID");

  const cancelled = executionService.cancelExecution(executionId);
  res.json({ cancelled });
}));

// ---------- Execution detail ----------

router.get("/:reportId/executions/:executionId", asyncHandler(async (req: Request, res: Response) => {
  const reportId = parseInt(String(req.params.reportId));
  const executionId = parseInt(String(req.params.executionId));
  if (isNaN(reportId)) throw validationError("Invalid report ID");
  if (isNaN(executionId)) throw validationError("Invalid execution ID");

  const conn = await getConnection();
  try {
    const execution = await executionRepo.findById(conn, executionId);
    if (!execution) throw notFoundError("Execution not found");
    res.json(execution);
  } finally {
    await conn.close();
  }
}));

export default router;
