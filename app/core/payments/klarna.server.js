// BNPL payment provider stub (Klarna-style — redirects to manual pending flow).
// It never talks to Klarna, so it only runs outside production
// (`registerBuiltins`) and accepts no webhooks.

import logger from '#/utils/logger.server.js';

const log = logger.child({ provider: 'klarna' });

export const klarnaProvider = {
  name: 'Klarna (Buy now, pay later)',
  requiresRedirect: true,

  /**
   * @param {{ orderId?: string, amountCents?: number, currency?: string, successUrl: string, cancelUrl: string }} params
   * @returns {Promise<{ id: string, url: string }>}
   */
  async createCheckoutSession({
    orderId,
    amountCents,
    currency,
    successUrl,
    cancelUrl,
  }) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('KLARNA_NOT_IMPLEMENTED');
    }

    const apiKey = process.env.KLARNA_API_KEY;
    if (!apiKey) {
      log.warn({ orderId }, 'Klarna API key missing — returning dev fallback');
      return {
        id: `klarna_stub_${orderId ?? 'unknown'}`,
        url: successUrl,
      };
    }

    log.info(
      { orderId, amountCents, currency, cancelUrl },
      'Klarna checkout session stub'
    );

    return {
      id: `klarna_${orderId}`,
      url: successUrl,
    };
  },

  async verifyWebhook() {
    throw new Error('Klarna webhooks cannot be verified');
  },

  async handleWebhookEvent() {
    return { type: 'payment.other' };
  },
};
