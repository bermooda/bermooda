// app/core/webhooks/job.server.js
// When outbound webhooks are sent: a LiteQuu job makes the first attempt, a
// timer the retries. Callers import queueWebhookDelivery from this module.

import logger from '#/utils/logger.server.js';
import { defineQueueJob } from '#/libs/queue.server.js';
import {
  attemptDelivery,
  attemptDueDeliveries,
  pruneDeliveries,
} from '#/core/webhooks/delivery.server.js';

/** How often due retries are looked for. */
const RETRY_INTERVAL_MS = 30_000;
const PRUNE_INTERVAL_MS = 24 * 60 * 60 * 1000;

const webhookDeliveryJob = defineQueueJob('webhook_delivery', {
  process: ({ deliveryId }) => attemptDelivery(deliveryId),
  onFailed: {
    message: 'Webhook delivery job crashed',
    source: 'core/webhooks/job.server webhookDeliveryJob',
  },
});

/**
 * Queue the first attempt of a webhook delivery.
 *
 * @param {{ deliveryId: string }} taskData
 * @returns {void}
 */
export function queueWebhookDelivery(taskData) {
  logger.info({ deliveryId: taskData.deliveryId }, 'Queueing webhook delivery');
  webhookDeliveryJob.add(taskData);
}

/** @type {ReturnType<typeof setInterval> | null} */
let timer = null;
let running = false;
let prunedAt = 0;

/** One round of the timer; skipped while the last one is still running. */
async function runRound() {
  if (running) return;
  running = true;
  try {
    await attemptDueDeliveries();
    if (Date.now() - prunedAt >= PRUNE_INTERVAL_MS) {
      const deleted = await pruneDeliveries();
      prunedAt = Date.now();
      if (deleted > 0)
        logger.info({ deleted }, 'Old webhook deliveries deleted');
    }
  } catch (err) {
    // Not alerted: the next round is 30 seconds away, and while the database
    // is down each one fails.
    logger.error({ err }, 'Webhook retries failed');
  } finally {
    running = false;
  }
}

/**
 * Start sending due webhook retries (and pruning old deliveries), now and
 * every 30 seconds. Several processes may do so. Idempotent; skipped in tests.
 */
export function startWebhookRetries() {
  if (process.env.NODE_ENV === 'test' || timer) return;
  void runRound();
  timer = setInterval(runRound, RETRY_INTERVAL_MS);
  timer.unref();
}

/** Stop the retry timer. Test use only. */
export function __stopWebhookRetries() {
  if (timer) clearInterval(timer);
  timer = null;
  prunedAt = 0;
}
