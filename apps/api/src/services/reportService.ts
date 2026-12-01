import type oracledb from "oracledb";
import { createHash } from "node:crypto";
import * as reportRepo from "../repositories/reportRepo.js";
import * as versionRepo from "../repositories/reportVersionRepo.js";
import * as columnRepo from "../repositories/reportColumnRepo.js";
import * as filterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import * as parameterRepo from "../repositories/reportParameterRepo.js";
import { emitSuccess } from "./auditService.js";

export async function createReport(
  conn: oracledb.Connection,
  input: {
    reportName: string;
    reportCode: string;
    description?: string;
    categoryId?: number;
    ownerUserId: number;
    reportMode: "VISUAL" | "SQL";
    createdBy?: string;
  }
) {
  const existing = await reportRepo.findByCode(conn, input.reportCode);
  if (existing) throw new Error("Report code already exists");

  const reportId = await reportRepo.insert(conn, {
    reportName: input.reportName,
    reportCode: input.reportCode,
    description: input.description,
    categoryId: input.categoryId,
    ownerUserId: input.ownerUserId,
    createdBy: input.createdBy,
  });

  const versionId = await versionRepo.insert(conn, {
    reportId,
    versionNumber: 1,
    status: "DRAFT",
    reportMode: input.reportMode,
    createdBy: input.createdBy,
  });

  await reportRepo.update(conn, reportId, { currentVersionId: versionId }, input.createdBy);
  await conn.commit();

  return { reportId, versionId };
}

export async function getReportWithVersion(
  conn: oracledb.Connection,
  reportId: number
) {
  const report = await reportRepo.findById(conn, reportId);
  if (!report) throw new Error("Report not found");

  let version = null;
  if (report.currentVersionId) {
    version = await versionRepo.findById(conn, report.currentVersionId);
  }

  let columns: Awaited<ReturnType<typeof columnRepo.findByVersionId>> = [];
  let filterFields: Awaited<ReturnType<typeof filterFieldRepo.findByVersionId>> = [];
  let parameters: Awaited<ReturnType<typeof parameterRepo.findByVersionId>> = [];

  if (version) {
    columns = await columnRepo.findByVersionId(conn, version.versionId);
    filterFields = await filterFieldRepo.findByVersionId(conn, version.versionId);
    parameters = await parameterRepo.findByVersionId(conn, version.versionId);
  }

  return { report, version, columns, filterFields, parameters };
}

export async function updateReport(
  conn: oracledb.Connection,
  reportId: number,
  input: {
    reportName?: string;
    description?: string;
    categoryId?: number | null;
  },
  updatedBy?: string
) {
  const report = await reportRepo.findById(conn, reportId);
  if (!report) throw new Error("Report not found");

  await reportRepo.update(conn, reportId, input, updatedBy);
  await conn.commit();
}

export async function updateVersionDefinition(
  conn: oracledb.Connection,
  versionId: number,
  input: {
    columns?: Array<{
      columnKey: string;
      resultAlias: string;
      sourceExpression: string;
      displayLabel: string;
      dataxDataType: string;
      formatMask?: string;
      isSelectable?: boolean;
      isDefaultOutput?: boolean;
      isSortable?: boolean;
      isSensitive?: boolean;
      displayOrder: number;
    }>;
    filterFields?: Array<{
      fieldKey: string;
      displayLabel: string;
      expression: string;
      dataxDataType: string;
      isCaseInsensitive?: boolean;
      isLargeInputEnabled?: boolean;
      valueSource?: string;
      staticValuesJson?: string;
      lookupQueryId?: number;
      displayOrder: number;
      operators?: string[];
    }>;
    parameters?: Array<{
      paramName: string;
      displayLabel: string;
      dataxDataType: string;
      isRequired?: boolean;
      isMultiValue?: boolean;
      defaultExpression?: string;
      defaultValue?: string;
      uiControl?: string;
      validationRulesJson?: string;
      isSensitive?: boolean;
      displayOrder: number;
    }>;
    sqlText?: string;
    adminBaseFilterJson?: string;
    visualDefinitionJson?: string;
    defaultSortJson?: string;
    rowLimit?: number;
    timeoutSeconds?: number;
  },
  updatedBy?: string
) {
  const version = await versionRepo.findById(conn, versionId);
  if (!version) throw new Error("Version not found");
  if (version.status !== "DRAFT") throw new Error("Can only update DRAFT versions");

  if (input.columns) {
    await columnRepo.replaceByVersionId(conn, versionId, input.columns);
  }
  if (input.filterFields) {
    await filterFieldRepo.replaceByVersionId(conn, versionId, input.filterFields);
  }
  if (input.parameters) {
    await parameterRepo.replaceByVersionId(conn, versionId, input.parameters);
  }

  const versionUpdates: Parameters<typeof versionRepo.update>[2] = {};
  if (input.sqlText !== undefined) versionUpdates.sqlText = input.sqlText;
  if (input.adminBaseFilterJson !== undefined) versionUpdates.adminBaseFilterJson = input.adminBaseFilterJson;
  if (input.visualDefinitionJson !== undefined) versionUpdates.visualDefinitionJson = input.visualDefinitionJson;
  if (input.defaultSortJson !== undefined) versionUpdates.defaultSortJson = input.defaultSortJson;
  if (input.rowLimit !== undefined) versionUpdates.rowLimit = input.rowLimit;
  if (input.timeoutSeconds !== undefined) versionUpdates.timeoutSeconds = input.timeoutSeconds;

  if (Object.keys(versionUpdates).length > 0) {
    await versionRepo.update(conn, versionId, versionUpdates, updatedBy);
  }

  const hashPayload = JSON.stringify({
    columns: input.columns,
    filterFields: input.filterFields,
    parameters: input.parameters,
    sqlText: input.sqlText,
    adminBaseFilterJson: input.adminBaseFilterJson,
    visualDefinitionJson: input.visualDefinitionJson,
  });
  const hash = createHash("sha256").update(hashPayload).digest("hex");
  await versionRepo.update(conn, versionId, { definitionHash: hash }, updatedBy);

  await conn.commit();
}

export async function transitionVersion(
  conn: oracledb.Connection,
  versionId: number,
  targetStatus: "TESTING" | "PUBLISHED" | "SUPERSEDED" | "ARCHIVED",
  updatedBy?: string
) {
  const version = await versionRepo.findById(conn, versionId);
  if (!version) throw new Error("Version not found");

  if (version.status === targetStatus) {
    return version;
  }

  const validTransitions: Record<string, string[]> = {
    DRAFT: ["TESTING", "ARCHIVED"],
    TESTING: ["DRAFT", "PUBLISHED"],
    PUBLISHED: ["SUPERSEDED", "ARCHIVED"],
    SUPERSEDED: ["ARCHIVED"],
    ARCHIVED: [],
  };

  const allowed = validTransitions[version.status] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new Error(`Cannot transition from ${version.status} to ${targetStatus}`);
  }

  const updates: Parameters<typeof versionRepo.update>[2] = { status: targetStatus };

  if (targetStatus === "PUBLISHED") {
    await versionRepo.supersedePublished(conn, version.reportId, updatedBy);
    updates.publishedAt = new Date();
    await reportRepo.update(conn, version.reportId, { currentVersionId: versionId }, updatedBy);
  }

  if (targetStatus === "SUPERSEDED") {
    updates.supersededAt = new Date();
  }

  await versionRepo.update(conn, versionId, updates, updatedBy);

  // Audit the transition (before commit so the INSERT is included)
  await emitSuccess(conn, {
    eventCategory: "REPORT",
    eventType: "VERSION_TRANSITION",
    actorUsername: updatedBy,
    targetType: "REPORT_VERSION",
    targetId: String(versionId),
    targetLabel: `${version.status} → ${targetStatus}`,
    detailJson: { fromStatus: version.status, toStatus: targetStatus, reportId: version.reportId },
  }).catch(() => {});

  await conn.commit();

  return await versionRepo.findById(conn, versionId);
}

export async function cloneVersion(
  conn: oracledb.Connection,
  sourceVersionId: number,
  createdBy?: string
) {
  const sourceVersion = await versionRepo.findById(conn, sourceVersionId);
  if (!sourceVersion) throw new Error("Source version not found");

  const nextVersionNum = await versionRepo.getNextVersionNumber(conn, sourceVersion.reportId);

  const newVersionId = await versionRepo.insert(conn, {
    reportId: sourceVersion.reportId,
    versionNumber: nextVersionNum,
    status: "DRAFT",
    reportMode: sourceVersion.reportMode,
    sqlMode: sourceVersion.sqlMode ?? undefined,
    sqlText: sourceVersion.sqlText ?? undefined,
    adminBaseFilterJson: sourceVersion.adminBaseFilterJson ?? undefined,
    visualDefinitionJson: sourceVersion.visualDefinitionJson ?? undefined,
    defaultSortJson: sourceVersion.defaultSortJson ?? undefined,
    rowLimit: sourceVersion.rowLimit ?? undefined,
    timeoutSeconds: sourceVersion.timeoutSeconds ?? undefined,
    createdBy,
  });

  const sourceColumns = await columnRepo.findByVersionId(conn, sourceVersionId);
  if (sourceColumns.length > 0) {
    await columnRepo.replaceByVersionId(
      conn,
      newVersionId,
      sourceColumns.map((c) => ({
        columnKey: c.columnKey,
        resultAlias: c.resultAlias,
        sourceExpression: c.sourceExpression,
        displayLabel: c.displayLabel,
        dataxDataType: c.dataxDataType,
        formatMask: c.formatMask ?? undefined,
        isSelectable: c.isSelectable,
        isDefaultOutput: c.isDefaultOutput,
        isSortable: c.isSortable,
        isSensitive: c.isSensitive,
        displayOrder: c.displayOrder,
      }))
    );
  }

  const sourceFilters = await filterFieldRepo.findByVersionId(conn, sourceVersionId);
  if (sourceFilters.length > 0) {
    const filterFields = await Promise.all(
      sourceFilters.map(async (f) => {
        const operators = await filterFieldRepo.getOperators(conn, f.filterFieldId);
        return {
          fieldKey: f.fieldKey,
          displayLabel: f.displayLabel,
          expression: f.expression,
          dataxDataType: f.dataxDataType,
          isCaseInsensitive: f.isCaseInsensitive,
          isLargeInputEnabled: f.isLargeInputEnabled,
          valueSource: f.valueSource,
          staticValuesJson: f.staticValuesJson ?? undefined,
          lookupQueryId: f.lookupQueryId ?? undefined,
          displayOrder: f.displayOrder,
          operators: operators.map((o) => o.operatorCode),
        };
      })
    );
    await filterFieldRepo.replaceByVersionId(conn, newVersionId, filterFields);
  }

  const sourceParams = await parameterRepo.findByVersionId(conn, sourceVersionId);
  if (sourceParams.length > 0) {
    await parameterRepo.replaceByVersionId(
      conn,
      newVersionId,
      sourceParams.map((p) => ({
        paramName: p.paramName,
        displayLabel: p.displayLabel,
        dataxDataType: p.dataxDataType,
        isRequired: p.isRequired,
        isMultiValue: p.isMultiValue,
        defaultExpression: p.defaultExpression ?? undefined,
        defaultValue: p.defaultValue ?? undefined,
        uiControl: p.uiControl,
        validationRulesJson: p.validationRulesJson ?? undefined,
        isSensitive: p.isSensitive,
        displayOrder: p.displayOrder,
      }))
    );
  }

  await conn.commit();
  return { versionId: newVersionId, versionNumber: nextVersionNum };
}

export async function listVersions(
  conn: oracledb.Connection,
  reportId: number
) {
  return await versionRepo.findByReportId(conn, reportId);
}

export async function getVersionDetail(
  conn: oracledb.Connection,
  versionId: number
) {
  const version = await versionRepo.findById(conn, versionId);
  if (!version) throw new Error("Version not found");

  const columns = await columnRepo.findByVersionId(conn, versionId);
  const filterFields = await filterFieldRepo.findByVersionId(conn, versionId);
  const parameters = await parameterRepo.findByVersionId(conn, versionId);

  return { version, columns, filterFields, parameters };
}
