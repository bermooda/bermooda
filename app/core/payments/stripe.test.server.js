import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';
import Stripe from 'stripe';

import { stubEnv } from '#/test/helpers/mock.js';

const PAYLOAD = JSON.stringify({ id: 'evt_1', type: 'customer.created' });

/** A provider that read STRIPE_WEBHOOK_SECRET as `secret`. */
async function providerWith(secret) {
  stubEnv('STRIPE_WEBHOOK_SECRET', secret);
  // The module reads its settings once, when it loads.
  return (
    await import(`./stripe.server.js?secret=${encodeURIComponent(secret)}`)
  ).stripeProvider;
}

function signedRequest(secret) {
  return new Request('https://shop.test/webhooks/stripe', {
    method: 'POST',
    headers: {
      'stripe-signature': Stripe.webhooks.generateTestHeaderString({
        payload: PAYLOAD,
        secret,
      }),
    },
    body: PAYLOAD,
  });
}

beforeEach(() => stubEnv('STRIPE_SECRET_KEY', 'sk_test_1'));

describe('stripeProvider.verifyWebhook', () => {
  it('accepts an event signed with the configured secret', async () => {
    const provider = await providerWith('whsec_real');
    const { event } = await provider.verifyWebhook(signedRequest('whsec_real'));
    expect(event.id).toBe('evt_1');
  });

  for (const secret of ['', 'your-webhook-secret']) {
    it(`refuses every event while the secret is "${secret}"`, async () => {
      const provider = await providerWith(secret);
      await expect(
        provider.verifyWebhook(signedRequest(secret))
      ).rejects.toThrow();
    });
  }
});
