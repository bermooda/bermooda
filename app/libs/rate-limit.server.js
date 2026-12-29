// app/libs/rate-limit.server.js
// Preset rate-limit policies and enforcement helpers.

import {
  consumeRateLimit,
  peekRateLimit,
} from '#/utils/rate-limit/index.server.js';
import { getClientIp } from '#/utils/request/index.server.js';

/**
 * Requests a client may send to one path per window.
 *
 * @type {Record<string, { limit: number, windowMs: number }>}
 */
export const RATE_LIMITS = {
  // Sign-in, password and Better Auth endpoints (credential guessing).
  'auth': { limit: 20, windowMs: 60_000 },
  // Signed-in admin pages (`adminAuthMiddleware`): the admin API's budget,
  // so staff behind one IP and repeated saves stay below it.
  'admin': { limit: 300, windowMs: 60_000 },
  'api-public': { limit: 120, windowMs: 60_000 },
  'api-admin': { limit: 300, windowMs: 60_000 },
  'webhooks': { limit: 200, windowMs: 60_000 },
  // CSP violation reports (`POST /csp-reports`): anonymous, and only logged.
  // Browsers batch Reporting API reports; legacy `report-uri` sends one per
  // violation.
  'csp-reports': { limit: 30, windowMs: 60_000 },
  // Unauthenticated /api/admin/v1/setup* (first admin, SETUP_TOKEN guess attempts).
  'setup': { limit: 10, windowMs: 60_000 },
};

/**
 * How many times a policy's `limit` a client may send over all its paths.
 * Paths carry ids and tokens, so without a total every guess would get a
 * budget of its own. High enough for a few people behind one IP who browse
 * account pages, which have the `auth` policy.
 */
export const TOTAL_LIMIT_FACTOR = 5;

/**
 * Resolve a stable client key from the request (client IP per `TRUST_PROXY`).
 *
 * @param {Request} request
 * @returns {string}
 */
export function getClientKey(request) {
  return getClientIp(request) ?? 'unknown';
}

/**
 * Count a request against a named policy: the client's budget for the path,
 * and its total over all paths (`TOTAL_LIMIT_FACTOR`). Requests over a path's
 * budget do not count toward the total.
 *
 * @param {Request} request
 * @param {keyof typeof RATE_LIMITS} policy
 * @returns {Response | null} The `429` response when the client is over the
 *   limit, otherwise null.
 */
export function checkRateLimit(request, policy) {
  const config = RATE_LIMITS[policy];
  if (!config) return null;

  const totalKey = `${policy}:${getClientKey(request)}`;
  const totalConfig = { ...config, limit: config.limit * TOTAL_LIMIT_FACTOR };

  // Look at the total first: a client over it must not fill the store with
  // buckets for new paths, which would push out the others.
  let result = peekRateLimit(totalKey, totalConfig);
  if (result.allowed) {
    result = consumeRateLimit(
      `${totalKey}:${new URL(request.url).pathname}`,
      config
    );
  }
  if (result.allowed) {
    consumeRateLimit(totalKey, totalConfig);
    return null;
  }

  return Response.json(
    {
      error: 'Too many requests',
      code: 'RATE_LIMITED',
      retryAfterMs: result.retryAfterMs,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(Math.ceil(result.retryAfterMs / 1000)),
        'X-RateLimit-Remaining': '0',
      },
    }
  );
}

/**
 * Rate-limiting middleware: answers `429` without calling the handler when the
 * client is over the policy's limit.
 *
 * It has the Remix router `(context, next)` signature. React Router accepts
 * it as well (its middleware arguments carry `request`, and a returned
 * `Response` ends the chain) while routes still move between the two.
 *
 * @param {keyof typeof RATE_LIMITS} policy
 * @returns {import('remix/router').Middleware}
 */
export function rateLimitMiddleware(policy) {
  return function rateLimitMiddlewareHandler(context, next) {
    return checkRateLimit(context.request, policy) ?? next();
  };
}
