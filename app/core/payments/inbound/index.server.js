// Inbound payment-provider webhook processing (POST /webhooks/:provider).

import { and, eq, isNull, lt } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { WebhookEvent } from '#/libs/db/schema/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import { getProvider } from '#/core/payments/index.server.js';

/**
 * How long a delivery may hold an event before another one may take it over
 * (the process that held it died).
 */
const CLAIM_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Resolve a payment provider id or throw a 404 domain error.
 *
 * @param {string} providerId
 * @returns {object}
 */
export function resolvePaymentProvider(providerId) {
  try {
    return getProvider(providerId);
  } catch {
    throw Object.assign(new Error('Unknown provider'), {
      code: 'PROVIDER_NOT_FOUND',
      status: 404,
    });
  }
}

/**
 * Normalize provider event type from common payload shapes.
 *
 * @param {object} event
 * @returns {string}
 */
export function normalizeWebhookEventType(event) {
  return event.type ?? event.event_type ?? 'unknown';
}

/**
 * Claim a webhook event for this delivery. `processedAt` stays empty until the
 * event is handled, so an event whose handling failed can be delivered again.
 *
 * @param {{ provider: string, eventId: string, type: string, payload: string }} values
 * @returns {Promise<string | null>} the event row's id, or null when the event
 *   was already processed
 */
async function claimWebhookEvent(values) {
  const [inserted] = await db
    .insert(WebhookEvent)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: WebhookEvent.id });
  if (inserted) return inserted.id;

  const [reclaimed] = await db
    .update(WebhookEvent)
    .set({ updatedAt: new Date() })
    .where(
      and(
        eq(WebhookEvent.provider, values.provider),
        eq(WebhookEvent.eventId, values.eventId),
        isNull(WebhookEvent.processedAt),
        lt(WebhookEvent.updatedAt, new Date(Date.now() - CLAIM_TIMEOUT_MS))
      )
    )
    .returning({ id: WebhookEvent.id });
  if (reclaimed) return reclaimed.id;

  const existing = await db.query.webhookEvent.findFirst({
    where: { provider: values.provider, eventId: values.eventId },
    columns: { processedAt: true },
  });
  if (existing?.processedAt) return null;

  // Not a success: if the other delivery fails, the provider must retry.
  throw Object.assign(new Error('Webhook event is being processed'), {
    code: 'EVENT_IN_PROGRESS',
    status: 409,
  });
}

/**
 * Verify, dedupe, persist, and dispatch a payment-provider webhook.
 *
 * @param {string} providerId
 * @param {Request} request
 * @returns {Promise<{ received: true, duplicate?: true }>}
 */
export async function processPaymentProviderWebhook(providerId, request) {
  const provider = resolvePaymentProvider(providerId);

  let event;
  let rawBody;
  try {
    ({ event, rawBody } = await provider.verifyWebhook(request));
  } catch (error) {
    logger.error({ err: error, providerId }, 'Webhook verification failed');
    throw Object.assign(new Error('Webhook verification failed'), {
      code: 'VERIFICATION_FAILED',
      status: 400,
    });
  }

  const claimId = await claimWebhookEvent({
    provider: providerId,
    eventId: event.id,
    type: normalizeWebhookEventType(event),
    payload: rawBody,
  });
  if (!claimId) return { received: true, duplicate: true };

  try {
    const result = await provider.handleWebhookEvent(event);
    await queueEmit(result.type, result);
  } catch (error) {
    // Release the event, so the provider's next delivery is not a duplicate.
    await db.delete(WebhookEvent).where(eq(WebhookEvent.id, claimId));
    throw error;
  }

  await db
    .update(WebhookEvent)
    .set({ processedAt: new Date() })
    .where(eq(WebhookEvent.id, claimId));

  return { received: true };
}
