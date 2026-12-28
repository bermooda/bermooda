// app/core/webhooks/index.server.js
// Outbound webhook subscription management and event fan-out.
// Deliveries are sent by webhooks/delivery.server.js, scheduled by
// webhooks/job.server.js.

import { eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import {
  buildPagination,
  normalizePagination,
} from '#/libs/db/pagination/index.server.js';
import {
  WebhookDelivery,
  WebhookSubscription,
} from '#/libs/db/schema/index.server.js';
import { parseOutboundUrl } from '#/libs/outbound/index.server.js';
import {
  DOMAIN_EVENT_WILDCARD,
  DOMAIN_EVENTS,
  isDomainEventOrWildcard,
} from '#/core/events/names/index.js';
import { queueWebhookDelivery } from '#/core/webhooks/job.server.js';

// ---------------------------------------------------------------------------
// Input + matching helpers
// ---------------------------------------------------------------------------

/**
 * Parse subscription events from a JSON string or array.
 *
 * @param {string|string[]|null|undefined} raw
 * @returns {string[]}
 */
export function parseSubscriptionEvents(raw) {
  if (Array.isArray(raw)) {
    return raw.map((event) => event.toString().trim()).filter(Boolean);
  }

  if (typeof raw === 'string' && raw.trim()) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw Object.assign(new Error('events must be an array'), {
        code: 'EVENTS_INVALID',
      });
    }
    return parsed.map((event) => event.toString().trim()).filter(Boolean);
  }

  return [];
}

/**
 * Validate webhook event names against supported domain events.
 *
 * @param {string[]} events
 */
export function validateSubscriptionEvents(events) {
  if (!Array.isArray(events) || events.length === 0) {
    throw Object.assign(new Error('events must be a non-empty array'), {
      code: 'EVENTS_REQUIRED',
    });
  }

  const invalid = events.filter((event) => !isDomainEventOrWildcard(event));
  if (invalid.length > 0) {
    throw Object.assign(
      new Error(`Unsupported webhook events: ${invalid.join(', ')}`),
      { code: 'EVENTS_INVALID' }
    );
  }
}

/**
 * Parse admin/API create payload into normalized subscription fields.
 *
 * @param {object} input
 * @returns {{ url: string, events: string[], secret: string, label: string|null }}
 */
export function parseCreateSubscriptionInput(input = {}) {
  const url = input.url?.toString().trim() ?? '';
  const secret = input.secret?.toString().trim() ?? '';
  const label = input.label?.toString().trim() || null;
  const events = parseSubscriptionEvents(input.events);

  if (!url) {
    throw Object.assign(new Error('url is required'), { code: 'URL_REQUIRED' });
  }
  parseOutboundUrl(url);

  if (!secret) {
    throw Object.assign(new Error('secret is required'), {
      code: 'SECRET_REQUIRED',
    });
  }

  validateSubscriptionEvents(events);

  return { url, events, secret, label };
}

/**
 * Parse admin/API update payload into normalized subscription fields.
 *
 * @param {object} input
 * @returns {{ active?: boolean, label?: string|null, url?: string, events?: string[], secret?: string }}
 */
export function parseUpdateSubscriptionInput(input = {}) {
  const parsed = {};

  if ('active' in input) {
    parsed.active =
      input.active === true || input.active === 'on' || input.active === 'true';
  }

  if ('label' in input) {
    parsed.label = input.label?.toString().trim() || null;
  }

  if ('url' in input) {
    const url = input.url?.toString().trim() ?? '';
    if (!url) {
      throw Object.assign(new Error('url is required'), {
        code: 'URL_REQUIRED',
      });
    }
    parseOutboundUrl(url);
    parsed.url = url;
  }

  if ('secret' in input) {
    const secret = input.secret?.toString().trim() ?? '';
    if (!secret) {
      throw Object.assign(new Error('secret is required'), {
        code: 'SECRET_REQUIRED',
      });
    }
    parsed.secret = secret;
  }

  if ('events' in input) {
    const events = parseSubscriptionEvents(input.events);
    validateSubscriptionEvents(events);
    parsed.events = events;
  }

  return parsed;
}

/**
 * Whether a subscription listens for a domain event.
 *
 * @param {string[]} subEvents
 * @param {string} eventName
 * @returns {boolean}
 */
export function subscriptionMatchesEvent(subEvents, eventName) {
  return (
    subEvents.includes(DOMAIN_EVENT_WILDCARD) || subEvents.includes(eventName)
  );
}

/**
 * Build the JSON payload POSTed to webhook endpoints.
 *
 * @param {string} event
 * @param {object} payload
 * @returns {string}
 */
export function buildWebhookDispatchPayload(event, payload) {
  return JSON.stringify({
    event,
    data: payload,
    timestamp: new Date().toISOString(),
  });
}

// ---------------------------------------------------------------------------
// Subscription CRUD
// ---------------------------------------------------------------------------

/**
 * Create a new webhook subscription.
 *
 * @param {{ url: string, events: string[], secret: string, label?: string }} params
 * @returns {Promise<object>}
 */
export async function createSubscription(params) {
  const { url, events, secret, label } = parseCreateSubscriptionInput(params);

  const [sub] = await db
    .insert(WebhookSubscription)
    .values({
      url,
      events: JSON.stringify(events),
      secret,
      label,
      active: true,
    })
    .returning();

  logger.info(
    { id: sub.id, url: sub.url, events },
    'Webhook subscription created'
  );
  return serializeSubscription(sub);
}

/**
 * List webhook subscriptions with pagination.
 *
 * @param {{ page?: number, limit?: number }} [opts]
 * @returns {Promise<{ subscriptions: object[], total: number, page: number, limit: number }>}
 */
export async function listSubscriptions({ page = 1, limit = 50 } = {}) {
  const {
    page: safePage,
    limit: safeLimit,
    offset,
  } = buildPagination({
    page,
    limit,
    defaultLimit: 50,
  });

  const [subs, total] = await Promise.all([
    db.query.webhookSubscription.findMany({
      orderBy: { createdAt: 'desc' },
      offset,
      limit: safeLimit,
    }),
    db.$count(WebhookSubscription),
  ]);

  return {
    subscriptions: subs.map(serializeSubscription),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

/**
 * Get a single webhook subscription by id.
 * @param {string} id
 * @returns {Promise<object>}
 */
export async function getSubscription(id) {
  const sub = await db.query.webhookSubscription.findFirst({ where: { id } });
  if (!sub) {
    throw Object.assign(new Error('Subscription not found'), {
      code: 'NOT_FOUND',
      status: 404,
    });
  }
  return serializeSubscription(sub);
}

/**
 * Update a webhook subscription.
 *
 * @param {string} id
 * @param {object} input
 * @returns {Promise<object>}
 */
export async function updateSubscription(id, input) {
  await getSubscription(id);
  const parsed = parseUpdateSubscriptionInput(input);

  if (Object.keys(parsed).length === 0) {
    throw Object.assign(new Error('No valid fields to update'), {
      code: 'NO_CHANGES',
    });
  }

  const data = { ...parsed };
  if (parsed.events) {
    data.events = JSON.stringify(parsed.events);
  }

  const [sub] = await db
    .update(WebhookSubscription)
    .set(data)
    .where(eq(WebhookSubscription.id, id))
    .returning();

  logger.info(
    { id, fields: Object.keys(parsed) },
    'Webhook subscription updated'
  );
  return serializeSubscription(sub);
}

/**
 * Delete a webhook subscription by id.
 * @param {string} id
 */
export async function deleteSubscription(id) {
  await getSubscription(id);
  await db.delete(WebhookSubscription).where(eq(WebhookSubscription.id, id));
  logger.info({ id }, 'Webhook subscription deleted');
}

/**
 * List recent deliveries for a subscription.
 * @param {string} subscriptionId
 * @param {{ limit?: number }} opts
 * @returns {Promise<object[]>}
 */
export async function listDeliveries(subscriptionId, { limit = 50 } = {}) {
  await getSubscription(subscriptionId);

  const { limit: safeLimit } = normalizePagination({
    limit,
    defaultLimit: 50,
  });
  const deliveries = await db.query.webhookDelivery.findMany({
    where: { subscriptionId },
    orderBy: { createdAt: 'desc' },
    limit: safeLimit,
  });
  return deliveries.map(serializeDelivery);
}

// ---------------------------------------------------------------------------
// Delivery dispatch
// ---------------------------------------------------------------------------

/**
 * Fan out a domain event to all active matching webhook subscriptions.
 * Creates WebhookDelivery records and enqueues delivery jobs.
 *
 * @param {string} event - domain event name
 * @param {object} payload - event payload
 */
export async function dispatchWebhookEvent(event, payload) {
  const subs = await db.query.webhookSubscription.findMany({
    where: { active: true },
  });

  const matching = subs.filter((sub) => {
    const subEvents = parseSubscriptionEvents(sub.events);
    return subscriptionMatchesEvent(subEvents, event);
  });

  if (matching.length === 0) return;

  const payloadJson = buildWebhookDispatchPayload(event, payload);

  await Promise.all(
    matching.map(async (sub) => {
      const [delivery] = await db
        .insert(WebhookDelivery)
        .values({
          subscriptionId: sub.id,
          event,
          payload: payloadJson,
          status: 'pending',
          // Due now: the retry timer sends it if the queued job is lost.
          nextRetryAt: new Date(),
        })
        .returning();

      queueWebhookDelivery({ deliveryId: delivery.id });
    })
  );
}

// ---------------------------------------------------------------------------
// Bootstrap subscriber registration
// ---------------------------------------------------------------------------

/**
 * Register domain-event subscribers that fan out to webhook subscriptions.
 * Call once from registerBuiltins() in bootstrap.server.js.
 *
 * @param {{ on: Function }} bus
 */
export function registerWebhookSubscribers({ on: busOn }) {
  for (const eventName of DOMAIN_EVENTS) {
    busOn(eventName, (payload) => dispatchWebhookEvent(eventName, payload));
  }
  logger.info(
    { count: DOMAIN_EVENTS.length },
    'Webhook subscribers registered'
  );
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

/**
 * A subscription for the admin and the API, without its signing secret.
 *
 * @param {typeof WebhookSubscription.$inferSelect} subscription
 */
function serializeSubscription({ secret: _secret, ...sub }) {
  return {
    ...sub,
    events: parseSubscriptionEvents(sub.events),
    createdAt: sub.createdAt?.toISOString?.() ?? sub.createdAt,
    updatedAt: sub.updatedAt?.toISOString?.() ?? sub.updatedAt,
  };
}

function serializeDelivery(d) {
  return {
    ...d,
    createdAt: d.createdAt?.toISOString?.() ?? d.createdAt,
    updatedAt: d.updatedAt?.toISOString?.() ?? d.updatedAt,
    lastAttemptAt: d.lastAttemptAt?.toISOString?.() ?? d.lastAttemptAt,
    nextRetryAt: d.nextRetryAt?.toISOString?.() ?? d.nextRetryAt,
  };
}
