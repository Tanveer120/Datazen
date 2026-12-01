import type oracledb from "oracledb";
import * as versionRepo from "../repositories/reportVersionRepo.js";
import * as reportRepo from "../repositories/reportRepo.js";
import * as columnRepo from "../repositories/reportColumnRepo.js";
import * as filterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import * as executionRepo from "../repositories/executionRepo.js";
import * as reportPermissionRepo from "../repositories/reportPermissionRepo.js";
import * as roleRepo from "../repositories/roleRepo.js";
import { compile, type CompileInput } from "../domain/compiler/index.js";
import { pruneTree, authorizeTree, type FilterNode } from "../domain/compiler/filterTree.js";
import type { SortSpec } from "../domain/compiler/sort.js";
import { createExecutionSession, assertAlive, type ExecutionSession } from "../oracle/executionSession.js";
import { truncateSessionData } from "../oracle/gtt.js";
import { runWithExecutionSession } from "../oracle/sessionGuard.js";
import { acquireSlot, releaseSlot } from "./semaphore.js";
import { largeInputSessionBindName } from "../domain/compiler/largeInput.js";
import { emitSuccess, emitFailure } from "./auditService.js";
import { generateInputFile, generateOutputFile } from "./auditFileService.js";
import { validationError, notFoundError, authzError } from "../domain/errors/AppError.js";
import { expandMultiValueBinds } from "../domain/compiler/multiValueParams.js";
import { createRateLimiter } from "../utils/rateLimit.js";

// ---------- Types ----------

export interface ExecuteReportInput {
  reportId: number;
  versionId: number;
  userId: number;
  /** Username of the executing user (for audit file naming) */
  username?: string;
  parameters?: Record<string, unknown>;
  page?: number;
  pageSize?: number;
  filterTree?: FilterNode | null;
  sorts?: SortSpec[];
  selectedColumns?: string[];
  /** Timeout override from version metadata (seconds) */
  timeoutOverride?: number;
}

export interface ExecutionResult {
  executionId: number;
  columns: Array<{ name: string; dbType: string }>;
  rows: Record<string, unknown>[];
  rowCount: number;
  elapsedMs: number;
  isTruncated: boolean;
  totalCount: number;
  auditFiles?: {
    inputFileName: string;
    outputFileName: string;
    dateFolder: string;
  };
}

export interface CountResult {
  totalCount: number;
}

// ---------- Rate limit (60/min/user for execute) ----------

const executeRateLimiter = createRateLimiter(60, 60_000);

function checkExecuteRateLimit(userId: number): { allowed: boolean; retryAfterMs?: number } {
  return executeRateLimiter.check(String(userId));
}

// ---------- In-flight execution tracking (for cancellation) ----------

const inFlight = new Map<number, ExecutionSession>();

export function cancelExecution(executionId: number): boolean {
  const session = inFlight.get(executionId);
  if (!session || session.released) return false;
  session.cancelled = true;
  // Break the underlying connection to abort any running Oracle statement
  try {
    session.conn.break().catch(() => {});
  } catch {
    // ignore
  }
  return true;
}

export function isInFlight(executionId: number): boolean {
  return inFlight.has(executionId);
}

// ---------- Timeout computation ----------

function computeTimeoutMs(versionTimeout: number | null, override?: number): number {
  const sec = override ?? versionTimeout ?? 120;
  return Math.min(sec, 600) * 1000; // Cap at 10 minutes
}

// ---------- Execute ----------

export function pruneBinds(sql: string, binds: Record<string, unknown>): Record<string, unknown> {
  const pruned: Record<string, unknown> = {};
  const matches = sql.match(/:([a-zA-Z0-9_]+)/g);
  if (!matches) return pruned;
  
  const uniqueNames = new Set(matches.map(m => m.slice(1).toUpperCase()));
  for (const key of Object.keys(binds)) {
    const upperKey = key.toUpperCase();
    if (uniqueNames.has(upperKey)) {
      pruned[key] = binds[key];
    }
  }
  return pruned;
}

// ---------- Report RBAC & column restriction helper ----------

export async function authorizeReportAccess<T extends { columnKey: string }>(
  conn: oracledb.Connection,
  reportId: number,
  userId: number,
  requiredGrant: "canRun" | "canExport",
  columns: T[]
): Promise<T[]> {
  const userRoles = await roleRepo.getUserRoles(conn, userId);
  const roleIds = userRoles.map((r) => r.roleId);
  const isAdmin = userRoles.some((r) => r.roleCode === "SYS_ADMIN");

  if (isAdmin) {
    return columns;
  }

  // If per-report permissions are configured for this report, enforce them.
  // Reports without any REPORT_PERMISSIONS rows rely on route-level RBAC (e.g. report.run).
  const reportPerms = await reportPermissionRepo.listByReportId(conn, reportId);
  if (reportPerms.length > 0) {
    const matching = reportPerms.filter(
      (p) =>
        (p.granteeType === "USER" && p.granteeId === userId) ||
        (p.granteeType === "ROLE" && roleIds.includes(p.granteeId))
    );
    const hasGrant = matching.some((p) => p[requiredGrant]);
    if (!hasGrant) {
      throw authzError(
        requiredGrant === "canExport"
          ? "You do not have permission to export this report"
          : "You do not have permission to run this report"
      );
    }
  }

  const restrictions = await reportPermissionRepo.listColumnRestrictions(conn, reportId);
  const hiddenColumnKeys = new Set(
    restrictions
      .filter(
        (r) =>
          r.isHidden &&
          ((r.granteeType === "USER" && r.granteeId === userId) ||
            (r.granteeType === "ROLE" && roleIds.includes(r.granteeId)))
      )
      .map((r) => r.columnKey)
  );

  return hiddenColumnKeys.size > 0
    ? columns.filter((c) => !hiddenColumnKeys.has(c.columnKey))
    : columns;
}

// ---------- Execute ----------

export async function executeReport(
  conn: oracledb.Connection,
  input: ExecuteReportInput
): Promise<ExecutionResult> {
  const {
    reportId,
    versionId,
    userId,
    username: inputUsername,
    parameters = {},
    page = 1,
    pageSize = 50,
    filterTree: rawFilterTree,
    sorts,
    selectedColumns,
    timeoutOverride,
  } = input;

  // Rate limit
  const rl = checkExecuteRateLimit(userId);
  if (!rl.allowed) {
    throw Object.assign(new Error("Rate limit exceeded"), {
      code: "RATE_LIMITED",
      retryAfterMs: rl.retryAfterMs,
    });
  }

  // Acquire concurrency slots (blocks if full)
  await acquireSlot(userId);

  const session = createExecutionSession(conn, userId, computeTimeoutMs(null, timeoutOverride));

  try {
    return await runWithExecutionSession(session, async () => {
      // Load the published version
      const version = await versionRepo.findById(conn, versionId);
      if (!version) throw notFoundError("Version not found");
      if (version.status !== "PUBLISHED") throw validationError("Report is not published");

      // Load report details for target name audit logging
      const report = await reportRepo.findById(conn, reportId);
      const reportName = report?.reportName ?? `REPORT ${reportId}`;
      const reportCode = report?.reportCode ?? `RPT${reportId}`;
      const auditUsername = inputUsername ?? `user_${userId}`;

      const sql = version.sqlText;
      if (!sql) throw validationError("Report SQL is not defined. Please save the report definition before running.");

      // Update timeout from version metadata
      session.deadlineMs = Date.now() + computeTimeoutMs(version.timeoutSeconds, timeoutOverride);

      // Load metadata & enforce per-report RBAC and column restrictions
      const rawColumns = await columnRepo.findByVersionId(conn, versionId);
      const columns = await authorizeReportAccess(conn, reportId, userId, "canRun", rawColumns);
      const filterFields = await filterFieldRepo.findByVersionId(conn, versionId);

      const compilerFilterFields = filterFields.map((f) => ({
        fieldKey: f.fieldKey,
        expression: f.expression,
        dataxDataType: f.dataxDataType,
        isCaseInsensitive: f.isCaseInsensitive,
        isLargeInputEnabled: f.isLargeInputEnabled,
      }));

      // Prune and authorize filter tree
      const filterTree = rawFilterTree
        ? authorizeTree(pruneTree(rawFilterTree), new Set(filterFields.map((f) => f.fieldKey)))
        : null;

      // Load parameter metadata for multi-value expansion
      const parameterRepo = await import("../repositories/reportParameterRepo.js");
      const paramMeta = await parameterRepo.findByVersionId(conn, versionId);
      const multiValueParams = paramMeta
        .filter((p) => p.isMultiValue)
        .map((p) => ({ paramName: p.paramName, isMultiValue: true, dataxDataType: p.dataxDataType }));

      let adminSql = sql;

      // If report mode is VISUAL, automatically inject parameter filters based on name matching
      if (version.reportMode === "VISUAL") {
        const conditions: string[] = [];
        for (const pm of paramMeta) {
          const paramValue = parameters[pm.paramName];
          if (paramValue !== undefined && paramValue !== null && paramValue !== "") {
            const cleanName = pm.paramName.replace(/^P_/, "").toUpperCase();

            const findCol = (nameToCheck: string) => {
              return columns.find((c) => {
                if (c.resultAlias && c.resultAlias.toUpperCase() === nameToCheck) return true;
                if (c.columnKey && c.columnKey.toUpperCase() === nameToCheck) return true;

                // Extract column name from sourceExpression (e.g. '"G"."CUSTOMER_ID"')
                if (c.sourceExpression) {
                  const parts = c.sourceExpression.split(".");
                  const colName = parts[parts.length - 1]?.replace(/"/g, "")?.toUpperCase();
                  if (colName === nameToCheck) return true;
                }
                return false;
              });
            };

            let matchingCol = findCol(cleanName);
            // Fallback for plural names (e.g. CUSTOMER_IDS -> CUSTOMER_ID)
            if (!matchingCol && cleanName.endsWith("S")) {
              const singularName = cleanName.slice(0, -1);
              matchingCol = findCol(singularName);
            }

            if (matchingCol && matchingCol.sourceExpression) {
              const qualifiedCol = matchingCol.sourceExpression;
              if (pm.isMultiValue) {
                conditions.push(`${qualifiedCol} IN (:${pm.paramName})`);
              } else {
                conditions.push(`${qualifiedCol} = :${pm.paramName}`);
              }
            }
          }
        }
        if (conditions.length > 0) {
          const fragment = `${conditions.map(c => `AND ${c}`).join(" ")}`;
          if (adminSql.includes("/* DATAZEN_FILTERS */")) {
            adminSql = adminSql.replace("/* DATAZEN_FILTERS */", `${fragment} /* DATAZEN_FILTERS */`);
          } else if (adminSql.includes("/* DATAX_FILTERS */")) {
            adminSql = adminSql.replace("/* DATAX_FILTERS */", `${fragment} /* DATAX_FILTERS */`);
          }
        }
      }

      // Expand multi-value parameters in SQL
      const paramsCopy = { ...parameters };
      let mvExpandedBinds: Record<string, unknown> = {};
      if (multiValueParams.length > 0) {
        const expanded = await expandMultiValueBinds(conn, adminSql, paramsCopy, multiValueParams, session.sessionId);
        adminSql = expanded.sql;
        mvExpandedBinds = expanded.binds;
      }

      // Compile
      const compileInput: CompileInput = {
        adminSql,
        filterMode: (version.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
        columns: columns.map((c) => ({
          resultAlias: c.resultAlias,
          isSelectable: c.isSelectable,
          isDefaultOutput: c.isDefaultOutput,
          dataxDataType: c.dataxDataType,
        })),
        filterFields: compilerFilterFields,
        filterTree,
        sorts,
        selectedColumns,
        adminBinds: { ...paramsCopy, ...mvExpandedBinds },
        page,
        pageSize,
      };

      const compiled = compile(compileInput);

      // Inject large input session ID into binds
      const sessionBindName = largeInputSessionBindName();
      if (compiled.bindParams[sessionBindName] !== undefined) {
        compiled.bindParams[sessionBindName] = session.sessionId;
      }

      // Record execution start
      const parameterSnapshot = JSON.stringify({
        parameters,
        filterTree,
        sorts,
        selectedColumns,
      });
      const executionId = await executionRepo.insert(conn, {
        reportId,
        versionId,
        executedBy: userId,
        parameterSnapshot,
      });
      session.executionId = executionId;
      inFlight.set(executionId, session);

      // Set per-statement timeout
      const remainingMs = session.deadlineMs - Date.now();
      (conn as unknown as { callTimeout: number }).callTimeout = Math.max(remainingMs - 5000, 10_000);

      // Execute data query
      const startTime = Date.now();
      try {
        assertAlive(session);

        const prunedDataBinds = pruneBinds(compiled.sql, compiled.bindParams);

        const result = await conn.execute(
          compiled.sql,
          prunedDataBinds as unknown as unknown[]
        );
        const elapsedMs = Date.now() - startTime;

        assertAlive(session);

        const resultColumns = (result.metaData ?? []).map((m) => ({
          name: String(m.name ?? ""),
          dbType: String((m as Record<string, unknown>).dbTypeName ?? ""),
        }));

        const resultRows = (result.rows ?? []) as Record<string, unknown>[];
        const rowCount = resultRows.length;
        const isTruncated = rowCount >= pageSize;

        // Execute count query
        let totalCount = rowCount;
        try {
          const prunedCountBinds = pruneBinds(compiled.countSql, compiled.bindParams);
          const countResult = await conn.execute(
            compiled.countSql,
            prunedCountBinds as unknown as unknown[]
          );
          const countRow = (countResult.rows?.[0] ?? []) as unknown[];
          totalCount = Number(countRow[0] ?? rowCount);
        } catch {
          totalCount = rowCount;
        }

        await executionRepo.markSuccess(conn, executionId, rowCount, elapsedMs, isTruncated);

        // Generate audit trail files (input + output)
        let inputFileName = "";
        let outputFileName = "";
        let auditDateFolder = "";
        try {
          const inputResult = await generateInputFile({
            username: auditUsername,
            reportCode,
            parameters,
            metadata: {
              filterTree: rawFilterTree ?? undefined,
              sorts: sorts ?? undefined,
              selectedColumns: selectedColumns ?? undefined,
            },
          });
          inputFileName = inputResult.fileName;
          auditDateFolder = inputResult.dateFolder;

          const outputResult = await generateOutputFile({
            username: auditUsername,
            reportCode,
            columns: resultColumns,
            rows: resultRows,
          });
          outputFileName = outputResult.fileName;
        } catch (auditErr) {
          // Audit file generation should never block execution
        }

        // Audit success (before commit so the INSERT is included)
        await emitSuccess(conn, {
          eventCategory: "REPORT_EXECUTION",
          eventType: "EXECUTE",
          actorUserId: userId,
          actorUsername: auditUsername,
          targetType: "REPORT",
          targetId: String(reportId),
          targetLabel: reportName,
          detailJson: { executionId, rowCount, elapsedMs, isTruncated, totalCount, inputFileName, outputFileName, auditDateFolder },
          executionId: String(executionId),
        }).catch(() => {});

        await conn.commit();

        // Cleanup GTT data
        await truncateSessionData(conn, session.sessionId).catch(() => {});

        return {
          executionId,
          columns: resultColumns,
          rows: resultRows,
          rowCount,
          elapsedMs,
          isTruncated,
          totalCount,
          auditFiles: (inputFileName && outputFileName) ? {
            inputFileName,
            outputFileName,
            dateFolder: auditDateFolder,
          } : undefined,
        };
      } catch (err: unknown) {
        const elapsedMs = Date.now() - startTime;
        const e = err as { message?: string; errorNum?: number; code?: string };
        const errorMsg = e.message ?? "Unknown error";

        // Determine error category and status
        let errorCategory = "INTERNAL";
        let status = "ERROR";
        if (e.code === "TIMEOUT") {
          errorCategory = "TIMEOUT";
          status = "TIMEOUT";
        } else if (e.code === "CANCELLED") {
          errorCategory = "CANCELLED";
          status = "CANCELLED";
        } else if (e.errorNum) {
          errorCategory = "ORACLE_EXECUTION";
        }

        await executionRepo.markError(conn, executionId, errorMsg, errorCategory, elapsedMs, status);

        // Generate audit input file for failed executions
        let failInputFileName = "";
        let failAuditDateFolder = "";
        try {
          const inputResult = await generateInputFile({
            username: auditUsername,
            reportCode,
            parameters,
            metadata: {
              filterTree: rawFilterTree ?? undefined,
              sorts: sorts ?? undefined,
              selectedColumns: selectedColumns ?? undefined,
              errorMsg,
              errorCategory,
            },
          });
          failInputFileName = inputResult.fileName;
          failAuditDateFolder = inputResult.dateFolder;
        } catch {
          // Audit file generation should never block execution
        }

        // Audit failure (before commit so the INSERT is included)
        await emitFailure(conn, {
          eventCategory: "REPORT_EXECUTION",
          eventType: "EXECUTE",
          actorUserId: userId,
          actorUsername: auditUsername,
          targetType: "REPORT",
          targetId: String(reportId),
          targetLabel: reportName,
          detailJson: { executionId, errorMsg, errorCategory, elapsedMs, inputFileName: failInputFileName, auditDateFolder: failAuditDateFolder },
          executionId: String(executionId),
        }).catch(() => {});

        await conn.commit();

        // Cleanup GTT data
        await truncateSessionData(conn, session.sessionId).catch(() => {});

        throw err;
      } finally {
        inFlight.delete(executionId);
        (conn as unknown as { callTimeout: number }).callTimeout = 0;
      }
    });
  } finally {
    releaseSlot(userId);
  }
}

// ---------- Count only ----------

export async function countReport(
  conn: oracledb.Connection,
  input: Omit<ExecuteReportInput, "page" | "pageSize">
): Promise<CountResult> {
  const { versionId, parameters = {}, filterTree: rawFilterTree, selectedColumns } = input;

  const version = await versionRepo.findById(conn, versionId);
  if (!version) throw notFoundError("Version not found");
  if (version.status !== "PUBLISHED") throw validationError("Report is not published");

  const sql = version.sqlText;
  if (!sql) throw validationError("Report SQL is not defined. Please save the report definition before running.");

  const columns = await columnRepo.findByVersionId(conn, versionId);
  const filterFields = await filterFieldRepo.findByVersionId(conn, versionId);

  const compilerFilterFields = filterFields.map((f) => ({
    fieldKey: f.fieldKey,
    expression: f.expression,
    dataxDataType: f.dataxDataType,
    isCaseInsensitive: f.isCaseInsensitive,
    isLargeInputEnabled: f.isLargeInputEnabled,
  }));

  const filterTree = rawFilterTree
    ? authorizeTree(pruneTree(rawFilterTree), new Set(filterFields.map((f) => f.fieldKey)))
    : null;

  // Load parameter metadata for multi-value expansion
  const parameterRepo = await import("../repositories/reportParameterRepo.js");
  const paramMeta = await parameterRepo.findByVersionId(conn, versionId);
  const multiValueParams = paramMeta
    .filter((p) => p.isMultiValue)
    .map((p) => ({ paramName: p.paramName, isMultiValue: true, dataxDataType: p.dataxDataType }));

  let adminSql = sql;
  const paramsCopy = { ...parameters };
  let mvExpandedBinds: Record<string, unknown> = {};
  if (multiValueParams.length > 0) {
    const expanded = await expandMultiValueBinds(conn, adminSql, paramsCopy, multiValueParams, "count-" + Date.now());
    adminSql = expanded.sql;
    mvExpandedBinds = expanded.binds;
  }

  const compiled = compile({
    adminSql,
    filterMode: (version.sqlMode as "WRAP" | "PLACEHOLDER") ?? "WRAP",
    columns: columns.map((c) => ({
      resultAlias: c.resultAlias,
      isSelectable: c.isSelectable,
      isDefaultOutput: c.isDefaultOutput,
      dataxDataType: c.dataxDataType,
    })),
    filterFields: compilerFilterFields,
    filterTree,
    selectedColumns,
    adminBinds: { ...paramsCopy, ...mvExpandedBinds },
    page: 1,
    pageSize: 1,
  });

  try {
    const result = await conn.execute(
      compiled.countSql,
      compiled.bindParams as unknown as unknown[]
    );
    const row = (result.rows?.[0] ?? []) as unknown[];
    return { totalCount: Number(row[0] ?? 0) };
  } catch {
    return { totalCount: 0 };
  }
}

// ---------- User definition ----------

export async function getUserReportDefinition(
  conn: oracledb.Connection,
  reportId: number,
  userPermissions: string[]
) {
  const reportRepo = await import("../repositories/reportRepo.js");
  const parameterRepo = await import("../repositories/reportParameterRepo.js");

  const reportRow = await reportRepo.findById(conn, reportId);
  if (!reportRow) return null;

  const versionId = reportRow.currentVersionId;
  if (!versionId) return null;

  const version = await versionRepo.findById(conn, versionId);
  if (!version || version.status !== "PUBLISHED") return null;

  const columns = await columnRepo.findByVersionId(conn, versionId);
  const filterFields = await filterFieldRepo.findByVersionId(conn, versionId);
  const parameters = await parameterRepo.findByVersionId(conn, versionId);

  const visibleColumns = columns.filter((c) => {
    if (!c.isSensitive) return true;
    return userPermissions.includes("execution.view.all");
  });

  const filterFieldsWithOps = await Promise.all(
    filterFields.map(async (f) => {
      const ops = await filterFieldRepo.getOperators(conn, f.filterFieldId);
      return {
        fieldKey: f.fieldKey,
        displayLabel: f.displayLabel,
        expression: f.expression,
        dataxDataType: f.dataxDataType,
        isCaseInsensitive: f.isCaseInsensitive,
        isLargeInputEnabled: f.isLargeInputEnabled,
        valueSource: f.valueSource,
        operators: ops.map((o) => o.operatorCode),
      };
    })
  );

  return {
    reportId: reportRow.reportId,
    reportName: reportRow.reportName,
    reportCode: reportRow.reportCode,
    description: reportRow.description,
    versionId: version.versionId,
    versionNumber: version.versionNumber,
    reportMode: version.reportMode,
    sqlMode: version.sqlMode,
    rowLimit: version.rowLimit,
    timeoutSeconds: version.timeoutSeconds,
    columns: visibleColumns.map((c) => ({
      columnKey: c.columnKey,
      resultAlias: c.resultAlias,
      displayLabel: c.displayLabel,
      dataxDataType: c.dataxDataType,
      isSelectable: c.isSelectable,
      isDefaultOutput: c.isDefaultOutput,
      isSortable: c.isSortable,
    })),
    filterFields: filterFieldsWithOps,
    parameters: parameters.map((p) => ({
      paramName: p.paramName,
      displayLabel: p.displayLabel,
      dataxDataType: p.dataxDataType,
      isRequired: p.isRequired,
      isMultiValue: p.isMultiValue,
      defaultValue: p.defaultValue,
      uiControl: p.uiControl,
    })),
  };
}
