// app/core/exports/scheduled.server.js
// Scheduled export CRUD and run orchestration.

import { and, eq, isNull } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { buildPagination } from '#/libs/db/pagination/index.server.js';
import { ExportRun, ScheduledExport } from '#/libs/db/schema/index.server.js';
import {
  parseCreateScheduledExportInput,
  serializeScheduledExport,
} from '#/core/exports/csv.server.js';
import { generateExport } from '#/core/exports/generators.server.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LIST_LIMIT = 50;
const RECENT_RUNS_LIMIT = 3;

const recentRuns = /** @type {const} */ ({
  runs: { orderBy: { createdAt: 'desc' }, limit: RECENT_RUNS_LIMIT },
});

/**
 * `date` moved `months` on, to the last day of the month when that is shorter
 * (31 January, then 28 February).
 *
 * @param {Date} date
 * @param {number} months
 */
function addMonths(date, months) {
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(date.getUTCDate(), lastDay));
  return result;
}

/**
 * The first run after `after` of a schedule that started at `start`: whole
 * days, weeks or months from `start`, however late earlier runs were.
 *
 * @param {string} schedule - one of `EXPORT_SCHEDULES`
 * @param {Date} start
 * @param {Date} after
 * @returns {Date}
 */
export function nextExportRun(schedule, start, after) {
  if (schedule === 'monthly') {
    const months =
      (after.getUTCFullYear() - start.getUTCFullYear()) * 12 +
      (after.getUTCMonth() - start.getUTCMonth());
    const next = addMonths(start, Math.max(months, 1));
    return next > after ? next : addMonths(start, months + 1);
  }

  const period = schedule === 'weekly' ? 7 * DAY_MS : DAY_MS;
  const elapsed = after.getTime() - start.getTime();
  const periods = Math.max(Math.floor(elapsed / period) + 1, 1);
  return new Date(start.getTime() + periods * period);
}

/**
 * Create a scheduled export definition. It first runs one period from now.
 */
export async function createScheduledExport(input) {
  const { label, exportType, schedule, filters, recipientEmail } =
    parseCreateScheduledExportInput(input);
  const createdAt = new Date();

  const [created] = await db
    .insert(ScheduledExport)
    .values({
      label,
      exportType,
      schedule,
      filtersJson: filters ? JSON.stringify(filters) : null,
      recipientEmail,
      active: true,
      createdAt,
      nextRunAt: nextExportRun(schedule, createdAt, createdAt),
    })
    .returning();

  return serializeScheduledExport(created);
}

/**
 * List scheduled exports with pagination.
 *
 * @param {{ page?: number, limit?: number }} [opts]
 * @returns {Promise<{ scheduledExports: object[], total: number, page: number, limit: number }>}
 */
export async function listScheduledExports({
  page = 1,
  limit = DEFAULT_LIST_LIMIT,
} = {}) {
  const {
    page: safePage,
    limit: safeLimit,
    offset,
  } = buildPagination({
    page,
    limit,
    defaultLimit: DEFAULT_LIST_LIMIT,
  });

  const [items, total] = await Promise.all([
    db.query.scheduledExport.findMany({
      orderBy: { createdAt: 'desc' },
      offset,
      limit: safeLimit,
      with: recentRuns,
    }),
    db.$count(ScheduledExport),
  ]);

  return {
    scheduledExports: items.map((item) => serializeScheduledExport(item)),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

/**
 * Get a scheduled export by id.
 *
 * @param {string} id
 */
export async function getScheduledExport(id) {
  const scheduledExport = await db.query.scheduledExport.findFirst({
    where: { id },
    with: recentRuns,
  });

  if (!scheduledExport) {
    throw Object.assign(new Error('Scheduled export not found'), {
      code: 'NOT_FOUND',
      status: 404,
    });
  }

  return serializeScheduledExport(scheduledExport);
}

/**
 * Delete a scheduled export by id.
 *
 * @param {string} id
 */
export async function deleteScheduledExport(id) {
  const existing = await db.query.scheduledExport.findFirst({ where: { id } });
  if (!existing) {
    throw Object.assign(new Error('Scheduled export not found'), {
      code: 'NOT_FOUND',
      status: 404,
    });
  }

  await db.delete(ScheduledExport).where(eq(ScheduledExport.id, id));
  return { deleted: true };
}

/**
 * Move every due scheduled export on to its next run and return the ids, so
 * the caller can run them. Each due export is returned to one caller only,
 * and once however many runs it missed.
 *
 * @param {Date} [now]
 * @returns {Promise<string[]>}
 */
export async function claimDueScheduledExports(now = new Date()) {
  const due = await db.query.scheduledExport.findMany({
    where: {
      active: true,
      OR: [{ nextRunAt: { isNull: true } }, { nextRunAt: { lte: now } }],
    },
  });

  const claimed = [];
  for (const { id, schedule, createdAt, nextRunAt } of due) {
    const rows = await db
      .update(ScheduledExport)
      .set({ nextRunAt: nextExportRun(schedule, createdAt, now) })
      .where(
        and(
          eq(ScheduledExport.id, id),
          eq(ScheduledExport.active, true),
          nextRunAt
            ? eq(ScheduledExport.nextRunAt, nextRunAt)
            : isNull(ScheduledExport.nextRunAt)
        )
      )
      .returning({ id: ScheduledExport.id });
    if (rows.length > 0) claimed.push(id);
  }
  return claimed;
}

/**
 * Run a scheduled export: generates CSV, stores ExportRun, updates lastRunAt.
 *
 * @param {string} scheduledExportId
 * @returns {Promise<{ runId: string, rowCount: number, label: string, recipientEmail: string | null }>}
 */
export async function runScheduledExport(scheduledExportId) {
  const scheduled = await db.query.scheduledExport.findFirst({
    where: { id: scheduledExportId },
  });
  if (!scheduled || !scheduled.active) {
    throw Object.assign(new Error('Scheduled export not found or inactive'), {
      code: 'NOT_FOUND',
    });
  }

  const [run] = await db
    .insert(ExportRun)
    .values({
      scheduledExportId,
      exportType: scheduled.exportType,
      status: 'pending',
    })
    .returning();

  try {
    const filters = scheduled.filtersJson
      ? JSON.parse(scheduled.filtersJson)
      : {};
    const { csv, rowCount } = await generateExport(
      scheduled.exportType,
      filters
    );

    await db.transaction(async (tx) => {
      await tx
        .update(ExportRun)
        .set({
          status: 'completed',
          rowCount,
          fileContent: csv,
          completedAt: new Date(),
        })
        .where(eq(ExportRun.id, run.id));
      await tx
        .update(ScheduledExport)
        .set({ lastRunAt: new Date() })
        .where(eq(ScheduledExport.id, scheduledExportId));
    });

    return {
      runId: run.id,
      rowCount,
      label: scheduled.label,
      recipientEmail: scheduled.recipientEmail,
    };
  } catch (err) {
    await db
      .update(ExportRun)
      .set({ status: 'failed', error: err.message, completedAt: new Date() })
      .where(eq(ExportRun.id, run.id));
    throw err;
  }
}
