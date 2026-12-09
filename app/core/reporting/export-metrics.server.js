// app/core/reporting/export-metrics.server.js
// Scheduled export health metrics for reporting.

import { and, count, eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { ExportRun, ScheduledExport } from '#/libs/db/schema/index.server.js';
import {
  DEFAULT_REPORT_LIMIT,
  MAX_REPORT_LIMIT,
  inRange,
  parseDateRange,
} from '#/core/reporting/shared.server.js';

/**
 * Scheduled export health metrics.
 *
 * @param {{ startDate?: string, endDate?: string, limit?: number }} [params]
 * @returns {Promise<{
 *   range: { start: string, end: string },
 *   schedules: Array<{ exportType: string, schedule: string, count: number }>,
 *   recentRuns: Array<{
 *     id: string,
 *     scheduledExportId: string | null,
 *     exportType: string,
 *     status: string,
 *     rowCount: number | null,
 *     error: string | null,
 *     createdAt: string,
 *     completedAt: string | null,
 *     hasFileContent: boolean,
 *   }>,
 *   failureRate: { total: number, failed: number, rate: number },
 * }>}
 */
export async function getExportMetrics(params = {}) {
  const range = parseDateRange(params);
  const limit = Math.min(
    Math.max(Number(params.limit) || DEFAULT_REPORT_LIMIT, 1),
    MAX_REPORT_LIMIT
  );

  const [grouped, recentRuns, total, failed] = await Promise.all([
    db
      .select({
        exportType: ScheduledExport.exportType,
        schedule: ScheduledExport.schedule,
        count: count(),
      })
      .from(ScheduledExport)
      .groupBy(ScheduledExport.exportType, ScheduledExport.schedule)
      .orderBy(ScheduledExport.exportType, ScheduledExport.schedule),
    db.query.exportRun.findMany({
      limit,
      orderBy: { createdAt: 'desc' },
      columns: {
        id: true,
        scheduledExportId: true,
        exportType: true,
        status: true,
        rowCount: true,
        error: true,
        createdAt: true,
        completedAt: true,
        fileContent: true,
      },
    }),
    db.$count(ExportRun, inRange(ExportRun.createdAt, range)),
    db.$count(
      ExportRun,
      and(inRange(ExportRun.createdAt, range), eq(ExportRun.status, 'failed'))
    ),
  ]);

  return {
    range: {
      start: range.start.toISOString(),
      end: range.end.toISOString(),
    },
    schedules: grouped,
    recentRuns: recentRuns.map((run) => ({
      id: run.id,
      scheduledExportId: run.scheduledExportId,
      exportType: run.exportType,
      status: run.status,
      rowCount: run.rowCount,
      error: run.error,
      createdAt: run.createdAt.toISOString(),
      completedAt: run.completedAt?.toISOString() ?? null,
      hasFileContent: Boolean(run.fileContent),
    })),
    failureRate: {
      total,
      failed,
      rate: total > 0 ? Math.round((failed / total) * 10000) / 100 : 0,
    },
  };
}
