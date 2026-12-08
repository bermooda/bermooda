// The protected customer account area (/account, /account/orders, …): its
// controllers run `middleware` behind the storefront group's.

import { loadAccountLayout } from '#/core/storefront/layout.server.js';

import { StorefrontKey } from '#/ui/storefront/page.server.jsx';

/**
 * Redirects to sign-in without a customer session; otherwise adds the
 * customer to the storefront layout data (`getStorefront(handle).customer`).
 *
 * @type {import('remix/router').Middleware}
 */
async function accountMiddleware(context, next) {
  const result = await loadAccountLayout({ request: context.request });
  if (result instanceof Response) return result;
  context.set(StorefrontKey, {
    ...context.get(StorefrontKey),
    customer: result.customer,
  });
  return next();
}

/** @type {import('remix/router').Middleware[]} */
export const middleware = [accountMiddleware];
