// app/core/webhooks/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  WebhookDelivery,
  WebhookSubscription,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { match, matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), warn: fn(), error: fn() },
});

await mockModule('#/core/webhooks/job.server.js', {
  queueWebhookDelivery: fn(),
});

const { DOMAIN_EVENT_WILDCARD } = await import('#/core/events/names/index.js');
const { queueWebhookDelivery } = await import('#/core/webhooks/job.server.js');
const {
  buildWebhookDispatchPayload,
  createSubscription,
  deleteSubscription,
  dispatchWebhookEvent,
  getSubscription,
  listDeliveries,
  listSubscriptions,
  parseCreateSubscriptionInput,
  parseSubscriptionEvents,
  parseUpdateSubscriptionInput,
  subscriptionMatchesEvent,
  updateSubscription,
  validateSubscriptionEvents,
} = await import('./index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** @param {Partial<typeof WebhookSubscription.$inferInsert>} [overrides] */
function insertSub(overrides = {}) {
  return insertRow(WebhookSubscription, {
    label: 'My hook',
    url: 'https://example.com/hook',
    events: '["order.created"]',
    secret: 'whsec_test',
    active: true,
    ...overrides,
  });
}

// ---------------------------------------------------------------------------

describe('parseSubscriptionEvents', () => {
  it('parses JSON strings and arrays', () => {
    expect(parseSubscriptionEvents('["order.created"]')).toEqual([
      'order.created',
    ]);
    expect(parseSubscriptionEvents(['payment.refunded'])).toEqual([
      'payment.refunded',
    ]);
  });

  it('returns an empty array for blank input', () => {
    expect(parseSubscriptionEvents('')).toEqual([]);
    expect(parseSubscriptionEvents(null)).toEqual([]);
  });
});

describe('validateSubscriptionEvents', () => {
  it('accepts supported events and wildcard', () => {
    expect(() =>
      validateSubscriptionEvents(['order.created', 'payment.refunded'])
    ).not.toThrow();
    expect(() => validateSubscriptionEvents(['*'])).not.toThrow();
  });

  it('throws EVENTS_REQUIRED for empty arrays', () => {
    expect(() => validateSubscriptionEvents([])).toThrow(
      matching(match.objectContaining({ code: 'EVENTS_REQUIRED' }))
    );
  });

  it('throws EVENTS_INVALID for unknown events', () => {
    expect(() => validateSubscriptionEvents(['cart.created'])).toThrow(
      matching(match.objectContaining({ code: 'EVENTS_INVALID' }))
    );
  });
});

describe('parseCreateSubscriptionInput', () => {
  it('normalizes create payload fields', () => {
    expect(
      parseCreateSubscriptionInput({
        url: ' https://example.com/hook ',
        secret: ' whsec_test ',
        label: ' ERP ',
        events: ['order.created'],
      })
    ).toEqual({
      url: 'https://example.com/hook',
      secret: 'whsec_test',
      label: 'ERP',
      events: ['order.created'],
    });
  });
});

describe('parseUpdateSubscriptionInput', () => {
  it('parses active and label updates', () => {
    expect(
      parseUpdateSubscriptionInput({ active: 'on', label: '  Prod ' })
    ).toEqual({
      active: true,
      label: 'Prod',
    });
  });
});

describe('subscriptionMatchesEvent', () => {
  it('matches explicit events and wildcard subscriptions', () => {
    expect(subscriptionMatchesEvent(['order.created'], 'order.created')).toBe(
      true
    );
    expect(
      subscriptionMatchesEvent(['payment.refunded'], 'order.created')
    ).toBe(false);
    expect(
      subscriptionMatchesEvent([DOMAIN_EVENT_WILDCARD], 'order.created')
    ).toBe(true);
  });
});

describe('buildWebhookDispatchPayload', () => {
  it('builds a JSON payload with event, data, and timestamp', () => {
    const payload = JSON.parse(
      buildWebhookDispatchPayload('order.created', { orderId: '123' })
    );
    expect(payload.event).toBe('order.created');
    expect(payload.data).toEqual({ orderId: '123' });
    expect(payload.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});

describe('createSubscription', () => {
  it('creates and returns a serialized subscription', async () => {
    const result = await createSubscription({
      url: 'https://example.com/hook',
      events: ['order.created'],
      secret: 'whsec_test',
      label: 'My hook',
    });

    expect(result).toMatchObject({
      url: 'https://example.com/hook',
      events: ['order.created'],
      label: 'My hook',
      active: true,
    });
    expect(result.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect('secret' in result).toBe(false);
    const row = await db.query.webhookSubscription.findFirst({
      where: { id: result.id },
    });
    expect(row?.events).toBe('["order.created"]');
  });

  it('throws URL_REQUIRED when url is empty', async () => {
    await expect(
      createSubscription({ url: '', events: ['order.created'], secret: 'x' })
    ).rejects.toMatchObject({ code: 'URL_REQUIRED' });
    expect(await db.$count(WebhookSubscription)).toBe(0);
  });

  it('refuses URLs that are not http(s) or not public', async () => {
    for (const [url, code] of [
      ['ftp://example.com', 'URL_INVALID'],
      ['http://127.0.0.1:3000/hook', 'URL_NOT_ALLOWED'],
    ]) {
      await expect(
        createSubscription({ url, events: ['order.created'], secret: 'x' })
      ).rejects.toMatchObject({ code });
    }
    expect(await db.$count(WebhookSubscription)).toBe(0);
  });

  it('throws EVENTS_REQUIRED when events is empty array', async () => {
    await expect(
      createSubscription({ url: 'https://x.com', events: [], secret: 'x' })
    ).rejects.toMatchObject({ code: 'EVENTS_REQUIRED' });
  });

  it('throws SECRET_REQUIRED when secret is empty', async () => {
    await expect(
      createSubscription({
        url: 'https://x.com',
        events: ['order.created'],
        secret: '',
      })
    ).rejects.toMatchObject({ code: 'SECRET_REQUIRED' });
  });

  it('throws EVENTS_INVALID for unsupported events', async () => {
    await expect(
      createSubscription({
        url: 'https://x.com',
        events: ['cart.created'],
        secret: 'secret',
      })
    ).rejects.toMatchObject({ code: 'EVENTS_INVALID' });
  });
});

// ---------------------------------------------------------------------------

describe('listSubscriptions', () => {
  it('returns paginated subscriptions, newest first, with events parsed', async () => {
    await insertSub({
      events: '["order.created"]',
      createdAt: new Date('2026-01-01'),
    });
    const newer = await insertSub({
      events: '["payment.refunded"]',
      createdAt: new Date('2026-01-02'),
    });

    const result = await listSubscriptions({ page: 1, limit: 1 });

    expect(result.subscriptions).toHaveLength(1);
    expect(result.subscriptions[0]).toMatchObject({
      id: newer.id,
      events: ['payment.refunded'],
    });
    expect(result.total).toBe(2);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(1);

    const second = await listSubscriptions({ page: 2, limit: 1 });
    expect(second.subscriptions[0].events).toEqual(['order.created']);
  });
});

// ---------------------------------------------------------------------------

describe('getSubscription', () => {
  it('returns a serialized subscription', async () => {
    const sub = await insertSub();
    const result = await getSubscription(sub.id);
    expect(result.id).toBe(sub.id);
    expect(result.events).toEqual(['order.created']);
    expect('secret' in result).toBe(false);
  });

  it('throws NOT_FOUND for unknown id', async () => {
    await expect(getSubscription('nonexistent')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

describe('updateSubscription', () => {
  it('updates fields and returns the serialized subscription', async () => {
    const sub = await insertSub();

    const result = await updateSubscription(sub.id, {
      active: false,
      events: ['payment.refunded'],
    });

    expect(result).toMatchObject({
      active: false,
      events: ['payment.refunded'],
    });
    const row = await db.query.webhookSubscription.findFirst({
      where: { id: sub.id },
    });
    expect(row).toMatchObject({
      active: false,
      events: '["payment.refunded"]',
    });
  });
});

describe('updateSubscription — url', () => {
  it('checks a new URL, and only that', async () => {
    const sub = await insertSub({ url: 'http://10.0.0.5/hook' });

    await expect(
      updateSubscription(sub.id, { url: 'http://10.0.0.6/hook' })
    ).rejects.toMatchObject({ code: 'URL_NOT_ALLOWED' });

    const updated = await updateSubscription(sub.id, { active: false });
    expect(updated.active).toBe(false);
  });
});

// ---------------------------------------------------------------------------

describe('deleteSubscription', () => {
  it('deletes the subscription', async () => {
    const sub = await insertSub();
    await deleteSubscription(sub.id);
    expect(await db.$count(WebhookSubscription)).toBe(0);
  });

  it('throws NOT_FOUND when subscription does not exist', async () => {
    await expect(deleteSubscription('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('listDeliveries', () => {
  it('lists the newest deliveries of a subscription', async () => {
    const sub = await insertSub();
    const other = await insertSub();
    for (const [subscriptionId, day] of [
      [sub.id, '01'],
      [sub.id, '02'],
      [other.id, '03'],
    ]) {
      await insertRow(WebhookDelivery, {
        subscriptionId,
        event: 'order.created',
        payload: '{}',
        createdAt: new Date(`2026-01-${day}T00:00:00.000Z`),
      });
    }

    const deliveries = await listDeliveries(sub.id, { limit: 1 });

    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      subscriptionId: sub.id,
      createdAt: '2026-01-02T00:00:00.000Z',
    });
  });

  it('throws NOT_FOUND when subscription does not exist', async () => {
    await expect(listDeliveries('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

// ---------------------------------------------------------------------------

describe('dispatchWebhookEvent', () => {
  it('creates a WebhookDelivery and queues delivery for matching subscriptions', async () => {
    const sub = await insertSub({
      events: '["order.created","payment.refunded"]',
    });
    await insertSub({ events: '["payment.refunded"]' });
    await insertSub({ events: '["order.created"]', active: false });

    await dispatchWebhookEvent('order.created', { orderId: '123' });

    const deliveries = await db.query.webhookDelivery.findMany();
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0]).toMatchObject({
      subscriptionId: sub.id,
      event: 'order.created',
      status: 'pending',
    });
    expect(JSON.parse(deliveries[0].payload).data).toEqual({ orderId: '123' });
    // Due at once, so the retry timer picks it up if the queued job is lost.
    expect(deliveries[0].nextRetryAt <= new Date()).toBe(true);
    expect(queueWebhookDelivery).toHaveBeenCalledWith({
      deliveryId: deliveries[0].id,
    });
  });

  it('matches wildcard "*" subscriptions', async () => {
    await insertSub({ events: '["*"]' });

    await dispatchWebhookEvent('order.cancelled', {});
    expect(queueWebhookDelivery).toHaveBeenCalledTimes(1);
  });

  it('does nothing when no active subscriptions match', async () => {
    await insertSub({ events: '["payment.refunded"]' });

    await dispatchWebhookEvent('order.created', {});
    expect(await db.$count(WebhookDelivery)).toBe(0);
    expect(queueWebhookDelivery).not.toHaveBeenCalled();
  });
});
