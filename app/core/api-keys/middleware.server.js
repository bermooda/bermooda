// Admin API key middleware for REST API route handlers.

import { createContextKey } from 'remix/router';

import {
  apiKeyCanAccessAdminApi,
  apiKeySatisfiesScope,
  validateApiKey,
} from '#/core/api-keys/index.server.js';

/** Router context key for the API key that `adminApiKeyMiddleware` accepted. */
export const adminApiKeyContext = createContextKey();

function insufficientScope() {
  return Response.json(
    { error: 'Insufficient scope', code: 'INSUFFICIENT_SCOPE' },
    { status: 403 }
  );
}

/**
 * Middleware to validate an Admin API key for /api/admin/v1/* routes.
 *
 * Accepts keys with `admin` or any granular admin-area scope.
 * On success, sets `adminApiKeyContext` so handlers can read the key via
 * `context.get(adminApiKeyContext)`.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {() => Promise<Response>} next
 */
export async function adminApiKeyMiddleware(context, next) {
  let apiKey;
  try {
    apiKey = await requireApiKey(context.request);
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }
  if (!apiKeyCanAccessAdminApi(apiKey.scopes ?? [])) {
    return insufficientScope();
  }
  context.set(adminApiKeyContext, apiKey);
  return next();
}

/**
 * Middleware that answers 403 unless the authenticated API key has a required
 * scope (`admin` satisfies all non-storefront scopes). Runs after
 * `adminApiKeyMiddleware`; use it as action middleware.
 *
 * @param {string} requiredScope
 */
export function requireAdminApiScope(requiredScope) {
  return function requireAdminApiScopeMiddleware(context, next) {
    const apiKey = context.get(adminApiKeyContext);
    if (!apiKey || !apiKeySatisfiesScope(apiKey.scopes ?? [], requiredScope)) {
      return insufficientScope();
    }
    return next();
  };
}

/**
 * Extract and validate an API key from the Authorization header.
 *
 * Returns the API key record (without the raw key or hash) on success.
 * Throws a JSON Response on failure.
 *
 * Prefer `adminApiKeyMiddleware` on /api/admin/v1/* routes. Use this directly
 * when middleware is not available.
 *
 * @param {Request} request
 * @param {string[]} [requiredScopes] - all listed scopes must be satisfied
 * @returns {Promise<object>} ApiKey record
 */
export async function requireApiKey(request, requiredScopes = []) {
  const authHeader = request.headers.get('Authorization') ?? '';
  const rawKey = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';

  try {
    return await validateApiKey(rawKey, requiredScopes);
  } catch (err) {
    throw Response.json(
      { error: err.message, code: err.code ?? 'UNAUTHORIZED' },
      { status: err.status ?? 401 }
    );
  }
}
