// app/core/webhooks/delivery.server.js
// Outbound webhook deliveries: signs and POSTs one, retries those that are
// due, and prunes old ones. `WebhookDelivery.nextRetryAt` is the schedule: a
// pending delivery is due once it has passed, whichever process looks.

import { createHmac } from 'crypto';

import { and, eq, inArray, isNull, lt, lte, or } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { WebhookDelivery } from '#/libs/db/schema/index.server.js';
import { postToPublicUrl } from '#/libs/outbound/index.server.js';

/** Waits before the retries, after the first attempt. */
export const RETRY_DELAYS_MS = [30_000, 120_000, 600_000, 1_800_000, 7_200_000];
export const MAX_ATTEMPTS = RETRY_DELAYS_MS.length + 1;

const REQUEST_TIMEOUT_MS = 30_000;
/**
 * How long an attempt keeps its delivery to itself. When the process dies
 * during the attempt, the delivery is due again after this.
 */
const CLAIM_MS = 4 * REQUEST_TIMEOUT_MS;
const MAX_RESPONSE_BYTES = 1024;

const DUE_BATCH_SIZE = 20;

/** Deliveries are a log for debugging; older ones are deleted. */
export const DELIVERY_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const PRUNE_BATCH_SIZE = 1000;

/**
 * @param {string} secret
 * @param {string} content
 * @returns {string} "sha256=<hex>"
 */
function sign(secret, content) {
  return 'sha256=' + createHmac('sha256', secret).update(content).digest('hex');
}

/**
 * Headers of a delivery attempt. `X-Bermooda-Signature` covers the body;
 * `X-Bermooda-Signature-V2` also covers the time of the attempt, so a receiver
 * can refuse a request that is replayed later.
 *
 * @param {{ id: string, event: string, payload: string }} delivery
 * @param {string} secret
 * @param {Date} now
 */
function deliveryHeaders({ id, event, payload }, secret, now) {
  const timestamp = String(Math.floor(now.getTime() / 1000));
  return {
    'Content-Type': 'application/json',
    'User-Agent': 'bermooda-webhooks',
    'X-Bermooda-Signature': sign(secret, payload),
    'X-Bermooda-Timestamp': timestamp,
    'X-Bermooda-Signature-V2': sign(secret, `${timestamp}.${payload}`),
    'X-Bermooda-Event': event,
    'X-Bermooda-Delivery': id,
  };
}

/**
 * @param {string} deliveryId
 * @param {Partial<typeof WebhookDelivery.$inferInsert>} values
 */
function updateDelivery(deliveryId, values) {
  return db
    .update(WebhookDelivery)
    .set(values)
    .where(eq(WebhookDelivery.id, deliveryId));
}

/**
 * Counts an attempt and keeps the delivery from other processes while it
 * runs.
 *
 * @param {{ id: string, attempts: number }} delivery
 * @param {Date} now
 * @returns {Promise<boolean>} false when it is not due, or another process
 *   has it
 */
async function claimDelivery({ id, attempts }, now) {
  const claimed = await db
    .update(WebhookDelivery)
    .set({
      attempts: attempts + 1,
      lastAttemptAt: now,
      nextRetryAt: new Date(now.getTime() + CLAIM_MS),
    })
    .where(
      and(
        eq(WebhookDelivery.id, id),
        eq(WebhookDelivery.status, 'pending'),
        eq(WebhookDelivery.attempts, attempts),
        // Deliveries from before the column have none.
        or(
          isNull(WebhookDelivery.nextRetryAt),
          lte(WebhookDelivery.nextRetryAt, now)
        )
      )
    )
    .returning({ id: WebhookDelivery.id });
  return claimed.length > 0;
}

/**
 * Attempts a delivery that is due, and records the outcome: `success`, a time
 * for the next attempt, or `failed` after the last one. Does nothing when the
 * delivery is done, not due, or another process is at it.
 *
 * @param {string} deliveryId
 * @returns {Promise<void>}
 */
export async function attemptDelivery(deliveryId) {
  const delivery = await db.query.webhookDelivery.findFirst({
    where: { id: deliveryId },
    with: { subscription: true },
  });
  if (!delivery) {
    logger.warn({ deliveryId }, 'Webhook delivery not found; skipping');
    return;
  }
  if (delivery.status !== 'pending') return;

  const { subscription } = delivery;
  if (!subscription.active) {
    await updateDelivery(deliveryId, {
      status: 'failed',
      error: 'The webhook is paused',
      nextRetryAt: null,
    });
    logger.info({ deliveryId }, 'Webhook paused; delivery dropped');
    return;
  }

  // An attempt that never recorded its outcome (the process died) counts.
  if (delivery.attempts >= MAX_ATTEMPTS) {
    await updateDelivery(deliveryId, { status: 'failed', nextRetryAt: null });
    return;
  }

  const now = new Date();
  if (!(await claimDelivery(delivery, now))) return;
  const attempt = delivery.attempts + 1;

  let responseStatus = null;
  let responseBody = null;
  let error = null;
  try {
    const response = await postToPublicUrl(subscription.url, {
      headers: deliveryHeaders(delivery, subscription.secret, now),
      body: delivery.payload,
      timeoutMs: REQUEST_TIMEOUT_MS,
      maxResponseBytes: MAX_RESPONSE_BYTES,
    });
    responseStatus = response.status;
    responseBody = response.body;
    if (responseStatus >= 300 && responseStatus < 400) {
      error = 'The endpoint redirects; redirects are not followed';
    }
  } catch (err) {
    error = err.message;
    logger.warn(
      { deliveryId, err: err.message, attempt },
      'Webhook HTTP error'
    );
  }

  const outcome = { responseStatus, responseBody, error };

  if (responseStatus >= 200 && responseStatus < 300) {
    await updateDelivery(deliveryId, {
      ...outcome,
      status: 'success',
      nextRetryAt: null,
    });
    logger.info(
      { deliveryId, url: subscription.url, attempt },
      'Webhook delivered'
    );
    return;
  }

  if (attempt < MAX_ATTEMPTS) {
    const delayMs = RETRY_DELAYS_MS[attempt - 1];
    await updateDelivery(deliveryId, {
      ...outcome,
      nextRetryAt: new Date(Date.now() + delayMs),
    });
    logger.info({ deliveryId, attempt, delayMs }, 'Webhook retry scheduled');
    return;
  }

  await updateDelivery(deliveryId, {
    ...outcome,
    status: 'failed',
    nextRetryAt: null,
  });
  logger.warn(
    { deliveryId, url: subscription.url },
    'Webhook permanently failed after max attempts'
  );
}

/**
 * Attempts every pending delivery that is due: retries, and deliveries a
 * process left behind when it stopped. Pending deliveries from before
 * `nextRetryAt` have no time and stay untouched: their events are stale.
 *
 * @returns {Promise<void>}
 */
export async function attemptDueDeliveries() {
  // Those that become due while this runs wait for the next call.
  const dueAt = new Date();
  for (;;) {
    const due = await db.query.webhookDelivery.findMany({
      where: { status: 'pending', nextRetryAt: { lte: dueAt } },
      orderBy: { nextRetryAt: 'asc' },
      limit: DUE_BATCH_SIZE,
      columns: { id: true },
    });

    const results = await Promise.allSettled(
      due.map(({ id }) => attemptDelivery(id))
    );
    const failure = results.find(({ status }) => status === 'rejected');
    if (failure) throw failure.reason;

    if (due.length < DUE_BATCH_SIZE) return;
  }
}

/**
 * Deletes deliveries older than `DELIVERY_RETENTION_MS`, in batches so a
 * large table is not locked for long.
 *
 * @returns {Promise<number>} deliveries deleted
 */
export async function pruneDeliveries() {
  const cutoff = new Date(Date.now() - DELIVERY_RETENTION_MS);
  let total = 0;
  for (;;) {
    const deleted = await db
      .delete(WebhookDelivery)
      .where(
        inArray(
          WebhookDelivery.id,
          db
            .select({ id: WebhookDelivery.id })
            .from(WebhookDelivery)
            .where(lt(WebhookDelivery.createdAt, cutoff))
            .limit(PRUNE_BATCH_SIZE)
        )
      )
      .returning({ id: WebhookDelivery.id });
    total += deleted.length;
    if (deleted.length < PRUNE_BATCH_SIZE) return total;
  }
}
