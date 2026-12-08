import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockProcessPaymentProviderWebhook } = vi.hoisted(() => ({
  mockProcessPaymentProviderWebhook: vi.fn(),
}));

vi.mock('#/core/payments/inbound/index.server.js', () => ({
  processPaymentProviderWebhook: mockProcessPaymentProviderWebhook,
}));

import { __resetRateLimits } from '#/utils/rate-limit/index.server.js';
import { RATE_LIMITS } from '#/libs/rate-limit.server.js';

import { fetchApp } from '#/test/helpers/router.js';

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
    expect(mockProcessPaymentProviderWebhook).toHaveBeenCalledWith(
      'stripe',
      expect.any(Request)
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
