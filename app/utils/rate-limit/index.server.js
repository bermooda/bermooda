// app/utils/rate-limit/index.server.js
// In-memory fixed-window rate limiter for auth, API, and webhook endpoints.

import { TTLCache } from '@isaacs/ttlcache';

// Buckets expire with their window. The cap bounds memory when many clients
// or paths are seen; past it, the buckets closest to expiry are dropped first.
const MAX_BUCKETS = 50_000;

/** @type {TTLCache<string, { count: number }>} */
const buckets = new TTLCache({ max: MAX_BUCKETS, checkAgeOnGet: true });

/**
 * @typedef {{ limit: number, windowMs: number }} RateLimitConfig
 */

/**
 * @typedef {{ allowed: boolean, remaining: number, retryAfterMs: number }} RateLimitResult
 */

/**
 * What the bucket has left, without taking from it (or creating it).
 *
 * @param {string} key
 * @param {Pick<RateLimitConfig, 'limit'>} config
 * @returns {RateLimitResult}
 */
export function peekRateLimit(key, { limit }) {
  const remaining = Math.max(0, limit - (buckets.get(key)?.count ?? 0));
  return {
    allowed: remaining > 0,
    remaining,
    retryAfterMs:
      remaining > 0 ? 0 : Math.max(0, Math.ceil(buckets.getRemainingTTL(key))),
  };
}

/**
 * Consume one token from the rate limit bucket.
 *
 * @param {string} key
 * @param {RateLimitConfig} config
 * @returns {RateLimitResult}
 */
export function consumeRateLimit(key, { limit, windowMs }) {
  const before = peekRateLimit(key, { limit });
  if (!before.allowed) return before;

  const bucket = buckets.get(key);
  if (bucket) bucket.count += 1;
  else buckets.set(key, { count: 1 }, { ttl: windowMs });

  return { ...before, remaining: before.remaining - 1 };
}

/** Reset all buckets — test use only. */
export function __resetRateLimits() {
  buckets.clear();
}

/**
 * Number of live buckets — test use only.
 *
 * @returns {number}
 */
export function __rateLimitBucketCount() {
  return buckets.size;
}
