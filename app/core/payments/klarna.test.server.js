import { afterEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { klarnaProvider } from '#/core/payments/klarna.server.js';

import { stubEnv, unstubAllEnvs } from '#/test/helpers/mock.js';

describe('klarnaProvider', () => {
  afterEach(() => unstubAllEnvs());

  it('accepts no webhooks, since it cannot verify them', async () => {
    await expect(klarnaProvider.verifyWebhook()).rejects.toThrow(
      'Klarna webhooks cannot be verified'
    );
  });

  it('does not simulate a checkout in production', async () => {
    stubEnv('NODE_ENV', 'production');
    stubEnv('KLARNA_API_KEY', 'key');

    await expect(
      klarnaProvider.createCheckoutSession({
        orderId: 'ord_1',
        successUrl: '/ok',
        cancelUrl: '/no',
      })
    ).rejects.toThrow('KLARNA_NOT_IMPLEMENTED');
  });
});
