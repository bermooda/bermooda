// app/core/payments/inbound.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { WebhookEvent } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { match, matching } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

const mockGetProvider = fn();
const mockQueueEmit = fn();

await mockModule('#/core/payments/index.server.js', {
  getProvider: mockGetProvider,
});
await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    error: fn(),
    warn: fn(),
    debug: fn(),
  },
});
await mockModule('#/core/events/job.server.js', {
  queueEmit: mockQueueEmit,
});

const {
  normalizeWebhookEventType,
  processPaymentProviderWebhook,
  resolvePaymentProvider,
} = await import('./index.server.js');

function makeRequest() {
  return new Request('http://localhost/webhooks/stripe', { method: 'POST' });
}

describe('resolvePaymentProvider', () => {
  it('returns the provider when registered', () => {
    const provider = { verifyWebhook: fn() };
    mockGetProvider.mockReturnValue(provider);
    expect(resolvePaymentProvider('stripe')).toBe(provider);
  });

  it('throws PROVIDER_NOT_FOUND for unknown providers', () => {
    mockGetProvider.mockImplementation(() => {
      throw new Error('Payment provider "unknown" is not registered');
    });
    expect(() => resolvePaymentProvider('unknown')).toThrow(
      matching(
        match.objectContaining({ code: 'PROVIDER_NOT_FOUND', status: 404 })
      )
    );
  });
});

describe('normalizeWebhookEventType', () => {
  it('prefers type, then event_type, then unknown', () => {
    expect(
      normalizeWebhookEventType({ type: 'payment_intent.succeeded' })
    ).toBe('payment_intent.succeeded');
    expect(
      normalizeWebhookEventType({ event_type: 'CHECKOUT.ORDER.APPROVED' })
    ).toBe('CHECKOUT.ORDER.APPROVED');
    expect(normalizeWebhookEventType({ id: 'evt_1' })).toBe('unknown');
  });
});

describe('processPaymentProviderWebhook', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    mockQueueEmit.mockResolvedValue(undefined);
  });

  it('returns duplicate when the event was already processed', async () => {
    const fakeEvent = { id: 'evt_dup', type: 'payment_intent.succeeded' };
    mockGetProvider.mockReturnValue({
      verifyWebhook: fn().mockResolvedValue({
        event: fakeEvent,
        rawBody: '{"id":"evt_dup"}',
      }),
    });
    await insertRow(WebhookEvent, {
      provider: 'stripe',
      eventId: 'evt_dup',
      type: 'payment_intent.succeeded',
      payload: '{}',
    });

    const result = await processPaymentProviderWebhook('stripe', makeRequest());

    expect(result).toEqual({ received: true, duplicate: true });
    expect(await db.$count(WebhookEvent)).toBe(1);
    expect(mockQueueEmit).not.toHaveBeenCalled();
  });

  it('persists the event and emits the domain result', async () => {
    const fakeEvent = { id: 'evt_new', type: 'payment_intent.succeeded' };
    const rawBody = '{"id":"evt_new"}';
    const domainResult = {
      type: 'payment.succeeded',
      orderId: 'ord_1',
      amount: 2000,
    };

    mockGetProvider.mockReturnValue({
      verifyWebhook: fn().mockResolvedValue({ event: fakeEvent, rawBody }),
      handleWebhookEvent: fn().mockResolvedValue(domainResult),
    });
    const result = await processPaymentProviderWebhook('stripe', makeRequest());

    expect(result).toEqual({ received: true });
    const events = await db.query.webhookEvent.findMany();
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      provider: 'stripe',
      eventId: 'evt_new',
      type: 'payment_intent.succeeded',
      payload: rawBody,
    });
    expect(mockQueueEmit).toHaveBeenCalledWith(
      'payment.succeeded',
      domainResult
    );
  });

  it('throws VERIFICATION_FAILED when signature verification fails', async () => {
    mockGetProvider.mockReturnValue({
      verifyWebhook: fn().mockRejectedValue(new Error('Invalid signature')),
    });

    await expect(
      processPaymentProviderWebhook('stripe', makeRequest())
    ).rejects.toMatchObject({
      code: 'VERIFICATION_FAILED',
      status: 400,
      message: 'Webhook verification failed',
    });
    expect(await db.$count(WebhookEvent)).toBe(0);
  });

  it('propagates processing errors from handleWebhookEvent', async () => {
    const fakeEvent = { id: 'evt_err', type: 'some.event' };
    mockGetProvider.mockReturnValue({
      verifyWebhook: fn().mockResolvedValue({
        event: fakeEvent,
        rawBody: '{}',
      }),
      handleWebhookEvent: fn().mockRejectedValue(new Error('DB exploded')),
    });
    await expect(
      processPaymentProviderWebhook('stripe', makeRequest())
    ).rejects.toThrow('DB exploded');
  });
});
