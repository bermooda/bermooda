import Queue from '@sturmfrei/litequu';

import logger from '#/utils/logger.server.js';
import { handleError } from '#/libs/error/index.server.js';

const queue = new Queue({
  dbPath: process.env.QUEUE_DATABASE_PATH,
});

/** How long finished jobs, and the data they carried, stay in the queue file. */
const COMPLETED_JOB_RETENTION_HOURS = 7 * 24;

/**
 * Start no more jobs, wait for the running ones and close the queue file. Jobs
 * that have not started, or are added while this waits, stay in the file and
 * run at the next start. server.js calls it on shutdown.
 *
 * @returns {Promise<void>}
 */
export async function closeQueue() {
  // LiteQuu's close() waits for a moment without a running job, but goes on
  // starting pending ones: with a backlog that moment may never come.
  queue.autoProcess = false;
  queue.maxConcurrent = 0;
  await queue.close();
}

/**
 * Delete the jobs that finished more than a week ago; LiteQuu keeps them
 * otherwise. Jobs that failed for good stay.
 *
 * @returns {{ count: number }}
 */
export function deleteCompletedJobs() {
  const { changes } = queue.cleanup(COMPLETED_JOB_RETENTION_HOURS);
  logger.info({ count: changes }, 'Completed queue jobs deleted');
  return { count: changes };
}

/**
 * Create a LiteQuu job with a processor and standardized failure alerting.
 * Uses the global queue singleton.
 *
 * @param {string} name
 * @param {{
 *   process: (taskData: unknown) => Promise<void>|void,
 *   onFailed: { message: string, source: string },
 * }} options
 * @returns {ReturnType<typeof queue.createJob>}
 */
export function defineQueueJob(name, { process, onFailed }) {
  const job = queue.createJob(name);
  job.process(process);
  job.on('failed', async (/** @type {{ error: unknown }} */ event) => {
    handleError(event.error, onFailed);
  });
  return job;
}

export default queue;
