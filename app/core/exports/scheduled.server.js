// app/core/exports/scheduled.server.js
// Scheduled export CRUD and run orchestration.

import { eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { buildPagination } from '#/libs/db/pagination/index.server.js';
import { ExportRun, ScheduledExport } from '#/libs/db/schema/index.server.js';
import {
  parseCreateScheduledExportInput,
  serializeScheduledExport,
} from '#/core/exports/csv.server.js';
import { generateExport } from '#/core/exports/generators.server.js';

const DEFAULT_LIST_LIMIT = 50;
const RECENT_RUNS_LIMIT = 3;

const recentRuns = /** @type {const} */ ({
  runs: { orderBy: { createdAt: 'desc' }, limit: RECENT_RUNS_LIMIT },
});

/**
 * Create a scheduled export definition.
 */
export async function createScheduledExport(input) {
  const { label, exportType, schedule, filters, recipientEmail } =
    parseCreateScheduledExportInput(input);

  const [created] = await db
    .insert(ScheduledExport)
    .values({
      label,
      exportType,
      schedule,
      filtersJson: filters ? JSON.stringify(filters) : null,
      recipientEmail,
      active: true,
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
 * Run a scheduled export: generates CSV, stores ExportRun, updates lastRunAt.
 *
 * @param {string} scheduledExportId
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

    return { runId: run.id, rowCount };
  } catch (err) {
    await db
      .update(ExportRun)
      .set({ status: 'failed', error: err.message, completedAt: new Date() })
      .where(eq(ExportRun.id, run.id));
    throw err;
  }
}
