// Which customer a public API request (/api/v1/*) may act for.

import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { requireApiKey } from '#/core/api-keys/middleware.server.js';

/**
 * Check that a request may act for the customer it names: it carries that
 * customer's own session, or an API key with the `orders:write` scope (a
 * trusted server). A customer id alone is not proof: it decides prices, store
 * credit and loyalty points.
 *
 * @param {Request} request
 * @param {string | null | undefined} customerId
 * @returns {Promise<string | undefined>} the id, or undefined when none is named
 * @throws {Error} `CUSTOMER_NOT_AUTHORIZED` (403)
 */
export async function authorizeApiCustomer(request, customerId) {
  if (!customerId) return undefined;

  const session = await getCustomerSession(request);
  if (session?.user?.id === customerId) return customerId;

  if (request.headers.has('Authorization')) {
    try {
      await requireApiKey(request, ['orders:write']);
      return customerId;
    } catch (error) {
      // requireApiKey throws a Response for a key it does not accept.
      if (!(error instanceof Response)) throw error;
    }
  }

  throw Object.assign(
    new Error(
      'Acting for a customer needs their session or an API key with the orders:write scope'
    ),
    { code: 'CUSTOMER_NOT_AUTHORIZED', status: 403 }
  );
}
