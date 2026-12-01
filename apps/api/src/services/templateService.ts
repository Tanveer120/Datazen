/**
 * Template Service
 *
 * CRUD operations for report templates and compatibility checks.
 * Templates save a user's execution state (parameters, filters, sorts, columns).
 * On load, compatibility is checked against the current report definition.
 */

import type oracledb from "oracledb";
import * as templateRepo from "../repositories/templateRepo.js";
import * as reportColumnRepo from "../repositories/reportColumnRepo.js";
import * as reportFilterFieldRepo from "../repositories/reportFilterFieldRepo.js";
import * as reportParameterRepo from "../repositories/reportParameterRepo.js";
import * as reportVersionRepo from "../repositories/reportVersionRepo.js";
import { check, type ReportDefinitionMeta } from "../domain/compatibility.js";
import { emitSuccess } from "./auditService.js";

// ---------- Create ----------

export async function createTemplate(
  conn: oracledb.Connection,
  input: {
    reportId: number;
    userId: number;
    templateName: string;
    description?: string;
    parameters?: Record<string, unknown>;
    filterTree?: unknown;
    sorts?: unknown;
    selectedColumns?: string[];
  },
  auditContext?: { requestId?: string; ipAddress?: string; userAgent?: string }
) {
  // Load current version and definition
  const report = await import("../repositories/reportRepo.js").then((m) =>
    m.findById(conn, input.reportId)
  );
  if (!report || !report.currentVersionId) throw new Error("Report not found or no current version");

  const version = await reportVersionRepo.findById(conn, report.currentVersionId);
  if (!version) throw new Error("Version not found");

  const def = await loadDefinitionMeta(conn, version.versionId);
  const compat = check(
    input.parameters ?? null,
    input.filterTree ?? null,
    input.sorts ?? null,
    input.selectedColumns ?? null,
    def
  );

  const templateId = await templateRepo.insert(conn, {
    reportId: input.reportId,
    versionId: version.versionId,
    userId: input.userId,
    templateName: input.templateName,
    description: input.description,
    parameters: input.parameters,
    filterTree: input.filterTree,
    sorts: input.sorts,
    selectedColumns: input.selectedColumns,
  });

  // Update compatibility status
  await templateRepo.update(conn, templateId, {
    compatibilityStatus: compat.status,
    lastCheckedAt: new Date(),
  });

  // Audit
  await emitSuccess(conn, {
    eventCategory: "TEMPLATE",
    eventType: "CREATE",
    actorUserId: input.userId,
    targetType: "TEMPLATE",
    targetId: String(templateId),
    targetLabel: input.templateName,
    detailJson: { reportId: input.reportId, versionId: version.versionId, status: compat.status },
    requestId: auditContext?.requestId,
    ipAddress: auditContext?.ipAddress,
    userAgent: auditContext?.userAgent,
  });

  return { templateId, compatibilityStatus: compat.status };
}

// ---------- Read ----------

export async function getTemplate(conn: oracledb.Connection, templateId: number, userId: number) {
  const template = await templateRepo.findById(conn, templateId);
  if (!template) throw new Error("Template not found");
  if (template.userId !== userId) throw new Error("Access denied");

  // Re-check compatibility against current version
  const report = await import("../repositories/reportRepo.js").then((m) =>
    m.findById(conn, template.reportId)
  );
  if (!report || !report.currentVersionId) return { template, compatibility: null };

  const version = await reportVersionRepo.findById(conn, report.currentVersionId);
  if (!version) return { template, compatibility: null };

  const def = await loadDefinitionMeta(conn, version.versionId);
  const compat = check(
    template.parameters,
    template.filterTree,
    template.sorts,
    template.selectedColumns,
    def
  );

  // Update stored status if changed
  if (compat.status !== template.compatibilityStatus) {
    await templateRepo.update(conn, templateId, {
      compatibilityStatus: compat.status,
      lastCheckedAt: new Date(),
    });
  }

  return { template, compatibility: compat };
}

export async function listUserTemplates(
  conn: oracledb.Connection,
  userId: number,
  page?: number,
  pageSize?: number
) {
  return templateRepo.findByUser(conn, userId, page, pageSize);
}

export async function listTemplatesForReport(
  conn: oracledb.Connection,
  reportId: number,
  userId: number
) {
  return templateRepo.findByReportAndUser(conn, reportId, userId);
}

// ---------- Update ----------

export async function updateTemplate(
  conn: oracledb.Connection,
  templateId: number,
  userId: number,
  input: {
    templateName?: string;
    description?: string;
    parameters?: Record<string, unknown>;
    filterTree?: unknown;
    sorts?: unknown;
    selectedColumns?: string[];
  },
  auditContext?: { requestId?: string; ipAddress?: string; userAgent?: string }
) {
  const existing = await templateRepo.findById(conn, templateId);
  if (!existing) throw new Error("Template not found");
  if (existing.userId !== userId) throw new Error("Access denied");

  await templateRepo.update(conn, templateId, input);

  await emitSuccess(conn, {
    eventCategory: "TEMPLATE",
    eventType: "UPDATE",
    actorUserId: userId,
    targetType: "TEMPLATE",
    targetId: String(templateId),
    targetLabel: input.templateName ?? existing.templateName,
    detailJson: { reportId: existing.reportId, changes: Object.keys(input) },
    requestId: auditContext?.requestId,
    ipAddress: auditContext?.ipAddress,
    userAgent: auditContext?.userAgent,
  });
}

// ---------- Delete ----------

export async function deleteTemplate(
  conn: oracledb.Connection,
  templateId: number,
  userId: number,
  auditContext?: { requestId?: string; ipAddress?: string; userAgent?: string }
) {
  const existing = await templateRepo.findById(conn, templateId);
  if (!existing) throw new Error("Template not found");
  if (existing.userId !== userId) throw new Error("Access denied");

  await templateRepo.remove(conn, templateId);

  await emitSuccess(conn, {
    eventCategory: "TEMPLATE",
    eventType: "DELETE",
    actorUserId: userId,
    targetType: "TEMPLATE",
    targetId: String(templateId),
    targetLabel: existing.templateName,
    detailJson: { reportId: existing.reportId },
    requestId: auditContext?.requestId,
    ipAddress: auditContext?.ipAddress,
    userAgent: auditContext?.userAgent,
  });
}

// ---------- Duplicate ----------

export async function duplicateTemplate(
  conn: oracledb.Connection,
  templateId: number,
  userId: number,
  newName?: string,
  auditContext?: { requestId?: string; ipAddress?: string; userAgent?: string }
) {
  const existing = await templateRepo.findById(conn, templateId);
  if (!existing) throw new Error("Template not found");
  if (existing.userId !== userId) throw new Error("Access denied");

  const { templateId: newId } = await createTemplate(
    conn,
    {
      reportId: existing.reportId,
      userId,
      templateName: newName ?? `${existing.templateName} (copy)`,
      description: existing.description ?? undefined,
      parameters: (existing.parameters as Record<string, unknown>) ?? undefined,
      filterTree: existing.filterTree ?? undefined,
      sorts: existing.sorts ?? undefined,
      selectedColumns: (existing.selectedColumns as string[]) ?? undefined,
    },
    auditContext
  );

  return { templateId: newId };
}

// ---------- Revalidate on publish ----------

export async function revalidateTemplatesOnPublish(
  conn: oracledb.Connection,
  versionId: number
) {
  // Find all templates for this version
  const result = await conn.execute(
    `SELECT TEMPLATE_ID FROM REPORT_TEMPLATES WHERE VERSION_ID = :1`,
    [versionId]
  );
  const templateIds = (result.rows ?? []).map((r) => (r as unknown[])[0] as number);

  if (templateIds.length === 0) return;

  const def = await loadDefinitionMeta(conn, versionId);

  for (const tid of templateIds) {
    const template = await templateRepo.findById(conn, tid);
    if (!template) continue;

    const compat = check(
      template.parameters,
      template.filterTree,
      template.sorts,
      template.selectedColumns,
      def
    );

    await templateRepo.update(conn, tid, {
      compatibilityStatus: compat.status,
      lastCheckedAt: new Date(),
    });
  }
}

// ---------- Favorites ----------

export async function toggleFavorite(
  conn: oracledb.Connection,
  reportId: number,
  userId: number
) {
  const isFav = await templateRepo.isFavorite(conn, reportId, userId);
  if (isFav) {
    await templateRepo.removeFavorite(conn, reportId, userId);
    return { favorited: false };
  }
  await templateRepo.addFavorite(conn, reportId, userId);
  return { favorited: true };
}

export async function listFavorites(conn: oracledb.Connection, userId: number) {
  return templateRepo.listFavorites(conn, userId);
}

// ---------- Helpers ----------

async function loadDefinitionMeta(
  conn: oracledb.Connection,
  versionId: number
): Promise<ReportDefinitionMeta> {
  const [columns, filterFields, parameters] = await Promise.all([
    reportColumnRepo.findByVersionId(conn, versionId),
    reportFilterFieldRepo.findByVersionId(conn, versionId),
    reportParameterRepo.findByVersionId(conn, versionId),
  ]);

  return {
    columns: columns.map((c) => ({
      columnKey: c.columnKey,
      resultAlias: c.resultAlias,
      dataxDataType: c.dataxDataType,
      isSelectable: c.isSelectable,
      isDefaultOutput: c.isDefaultOutput,
      isSortable: c.isSortable,
    })),
    filterFields: filterFields.map((f) => ({
      fieldKey: f.fieldKey,
      dataxDataType: f.dataxDataType,
      isCaseInsensitive: f.isCaseInsensitive,
    })),
    parameters: parameters.map((p) => ({
      paramName: p.paramName,
      dataxDataType: p.dataxDataType,
      isRequired: p.isRequired,
      defaultValue: p.defaultValue,
    })),
  };
}
