// Generic payment webhook dispatcher — POST /webhooks/:provider

import { createController } from 'remix/router';

import { jsonPaymentWebhookError } from '#/libs/api/webhooks/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { rateLimitMiddleware } from '#/libs/rate-limit.server.js';
import { processPaymentProviderWebhook } from '#/core/payments/inbound/index.server.js';

import { routes } from '#/routes.js';

/**
 * @param {{ request: Request, params: { provider: string } }} args
 * @returns {Promise<Response>}
 */
async function action({ request, params }) {
  try {
    const result = await processPaymentProviderWebhook(
      params.provider,
      request
    );
    return Response.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof Response) return error;

    if (error?.status === 404 || error?.code === 'PROVIDER_NOT_FOUND') {
      return Response.json({ error: 'Unknown provider' }, { status: 404 });
    }

    if (
      error?.code === 'VERIFICATION_FAILED' ||
      error?.code === 'EVENT_IN_PROGRESS' ||
      error?.status === 400
    ) {
      return jsonPaymentWebhookError(error);
    }

    // Any status but 2xx makes the provider deliver the event again.
    const { data, init } = handleError(error, {
      source: 'webhooks.payment',
      metadata: { provider: params.provider },
      userMessage: 'Webhook processing failed',
      status: 500,
    });
    return Response.json({ error: data.error }, init);
  }
}

export default createController(routes.webhooks.$provider, {
  middleware: [rateLimitMiddleware('webhooks')],
  actions: { action },
});
