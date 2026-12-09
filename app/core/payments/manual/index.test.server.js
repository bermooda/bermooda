// app/core/payments/manual.test.server.js

import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { manualProvider } from '#/core/payments/manual/index.server.js';

describe('manualProvider', () => {
  it('does not require redirect', () => {
    expect(manualProvider.requiresRedirect).toBe(false);
  });

  it('returns manual checkout session pointing to success URL', async () => {
    const result = await manualProvider.createCheckoutSession({
      orderId: 'ord_1',
      successUrl: 'https://example.com/thank-you',
    });

    expect(result.manual).toBe(true);
    expect(result.url).toBe('https://example.com/thank-you');
  });
});
