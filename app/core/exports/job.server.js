// app/core/exports/job.server.js
// LiteQuu worker for scheduled CSV exports.
// Callers import queueScheduledExport from this module.

import logger from '#/utils/logger.server.js';
import { defineQueueJob } from '#/libs/queue.server.js';
import {
  claimDueScheduledExports,
  runScheduledExport,
} from '#/core/exports/index.server.js';
import { queueExportReady } from '#/emails/job.server.js';

const scheduledExportJob = defineQueueJob('scheduled_export', {
  process: async (taskData) => {
    const { scheduledExportId } = taskData;
    const result = await runScheduledExport(scheduledExportId);
    logger.info(
      { scheduledExportId, runId: result.runId, rowCount: result.rowCount },
      'Scheduled export completed'
    );
    if (result.recipientEmail) {
      queueExportReady({
        email: result.recipientEmail,
        label: result.label,
        runId: result.runId,
        rowCount: result.rowCount,
      });
    }
  },
  onFailed: {
    message: 'Scheduled export job failed',
    source: 'core/exports/job.server scheduledExportJob',
  },
});

/**
 * Queue a scheduled export run.
 *
 * @param {{ scheduledExportId: string }} taskData
 * @returns {void}
 */
export function queueScheduledExport(taskData) {
  logger.info(
    { scheduledExportId: taskData.scheduledExportId },
    'Queueing scheduled export'
  );
  scheduledExportJob.add(taskData);
}

/**
 * Queue the scheduled exports that are due. The scheduler calls it every few
 * minutes (`#/core/scheduler/jobs.server.js`).
 *
 * @returns {Promise<{ queued: number }>}
 */
export async function queueDueScheduledExports() {
  const ids = await claimDueScheduledExports();
  for (const scheduledExportId of ids) {
    queueScheduledExport({ scheduledExportId });
  }
  return { queued: ids.length };
}
