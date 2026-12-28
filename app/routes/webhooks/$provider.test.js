import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule } from '#/test/helpers/mock.js';

const mockProcessPaymentProviderWebhook = fn();

await mockModule('#/core/payments/inbound/index.server.js', {
  processPaymentProviderWebhook: mockProcessPaymentProviderWebhook,
});

const { __resetRateLimits } =
  await import('#/utils/rate-limit/index.server.js');
const { RATE_LIMITS } = await import('#/libs/rate-limit.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {string} [provider] @param {string} [method] */
function deliver(provider = 'stripe', method = 'POST') {
  return fetchApp(`/webhooks/${provider}`, {
    method,
    headers: { 'X-Forwarded-For': '203.0.113.9' },
  });
}

beforeEach(() => {
  __resetRateLimits();
});

describe('POST /webhooks/:provider', () => {
  it('returns 200 with the core helper result', async () => {
    mockProcessPaymentProviderWebhook.mockResolvedValue({ received: true });

    const res = await deliver();

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ received: true });
    expectCalledWith(
      mockProcessPaymentProviderWebhook,
      'stripe',
      match.any(Request)
    );
  });

  it('returns 404 for unknown providers', async () => {
    mockProcessPaymentProviderWebhook.mockRejectedValue(
      Object.assign(new Error('Unknown provider'), {
        code: 'PROVIDER_NOT_FOUND',
        status: 404,
      })
    );

    const res = await deliver('unknown');

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ error: 'Unknown provider' });
  });

  it('returns 400 when verification fails', async () => {
    mockProcessPaymentProviderWebhook.mockRejectedValue(
      Object.assign(new Error('Webhook verification failed'), {
        code: 'VERIFICATION_FAILED',
        status: 400,
      })
    );

    const res = await deliver();

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({
      error: 'Webhook verification failed',
    });
  });

  it('returns 500 without the error details when processing fails', async () => {
    mockProcessPaymentProviderWebhook.mockRejectedValue(
      new Error('Failed query: insert into "Order"')
    );

    const res = await deliver();

    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toEqual({
      error: 'Webhook processing failed',
    });
  });

  it('returns 409 while the event is being processed', async () => {
    mockProcessPaymentProviderWebhook.mockRejectedValue(
      Object.assign(new Error('Webhook event is being processed'), {
        code: 'EVENT_IN_PROGRESS',
        status: 409,
      })
    );

    const res = await deliver();

    expect(res.status).toBe(409);
  });

  it('applies the webhooks rate limit', async () => {
    mockProcessPaymentProviderWebhook.mockResolvedValue({ received: true });
    for (let i = 0; i < RATE_LIMITS.webhooks.limit; i++) await deliver();

    const res = await deliver();

    expect(res.status).toBe(429);
  });

  it('does not process other methods', async () => {
    const res = await deliver('stripe', 'PUT');

    expect(res.status).toBe(405);
    expect(mockProcessPaymentProviderWebhook).not.toHaveBeenCalled();
  });

  it('answers GET with 405 and Allow: POST', async () => {
    const res = await deliver('stripe', 'GET');

    expect(res.status).toBe(405);
    expect(res.headers.get('Allow')).toBe('POST');
    expect(mockProcessPaymentProviderWebhook).not.toHaveBeenCalled();
  });
});
