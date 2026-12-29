// app/core/scheduler/jobs.server.js
// The recurring jobs of the shop (docs/background-jobs.md). To add one, add an
// entry here: `./index.server.js` does the rest.

import { deleteCompletedJobs } from '#/libs/queue.server.js';
import { expireCarts } from '#/core/cart/index.server.js';
import { queueDueScheduledExports } from '#/core/exports/job.server.js';
import { processAbandonedCarts } from '#/core/marketing/index.server.js';
import {
  clearOldExportFiles,
  clearOldWebhookPayloads,
  deleteExpiredAuthRows,
} from '#/core/retention/index.server.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** @type {import('#/core/scheduler/index.server.js').ScheduledJob[]} */
export const scheduledJobs = [
  {
    name: 'abandoned-cart-reminders',
    everyMs: 15 * MINUTE_MS,
    run: processAbandonedCarts,
  },
  {
    name: 'scheduled-exports',
    everyMs: 5 * MINUTE_MS,
    run: queueDueScheduledExports,
  },
  { name: 'expired-carts', everyMs: DAY_MS, run: expireCarts },
  { name: 'expired-auth-rows', everyMs: DAY_MS, run: deleteExpiredAuthRows },
  {
    name: 'old-webhook-payloads',
    everyMs: DAY_MS,
    run: clearOldWebhookPayloads,
  },
  { name: 'old-export-files', everyMs: DAY_MS, run: clearOldExportFiles },
  {
    // The queue is a file next to each process, not part of the database.
    name: 'completed-queue-jobs',
    everyMs: DAY_MS,
    perProcess: true,
    run: deleteCompletedJobs,
  },
];
