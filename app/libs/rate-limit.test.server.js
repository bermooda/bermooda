import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { __resetRateLimits } from '#/utils/rate-limit/index.server.js';
import {
  checkRateLimit,
  RATE_LIMITS,
  rateLimitMiddleware,
} from '#/libs/rate-limit.server.js';

import { fn } from '#/test/helpers/mock.js';

/** @param {string} path @param {string} [ip] */
function contextFor(path, ip = '203.0.113.7') {
  return {
    request: new Request(`http://shop.test${path}`, {
      headers: { 'X-Forwarded-For': ip },
    }),
  };
}

beforeEach(() => {
  __resetRateLimits();
});

describe('rateLimitMiddleware', () => {
  it('calls the handler until the limit, then answers 429', async () => {
    const middleware = rateLimitMiddleware('setup');
    const next = fn(async () => new Response('ok'));
    const { limit } = RATE_LIMITS.setup;

    for (let i = 0; i < limit; i++) {
      const response = await middleware(
        contextFor('/api/admin/v1/setup'),
        next
      );
      expect(response.status).toBe(200);
    }
    const limited = await middleware(contextFor('/api/admin/v1/setup'), next);

    expect(next).toHaveBeenCalledTimes(limit);
    expect(limited.status).toBe(429);
    expect(limited.headers.get('X-RateLimit-Remaining')).toBe('0');
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    await expect(limited.json()).resolves.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });

  it('counts each client and policy separately', async () => {
    const setup = rateLimitMiddleware('setup');
    const auth = rateLimitMiddleware('auth');
    const next = async () => new Response('ok');
    for (let i = 0; i < RATE_LIMITS.setup.limit; i++) {
      await setup(contextFor('/x'), next);
    }

    expect((await setup(contextFor('/x'), next)).status).toBe(429);
    expect((await setup(contextFor('/x', '198.51.100.1'), next)).status).toBe(
      200
    );
    expect((await auth(contextFor('/x'), next)).status).toBe(200);
  });

  it('gives signed-in admin pages more than the sign-in budget', () => {
    const page = () => contextFor('/admin/settings').request;
    for (let i = 0; i < RATE_LIMITS.auth.limit + 1; i++) {
      expect(checkRateLimit(page(), 'admin')).toBe(null);
    }
    expect(checkRateLimit(page(), 'auth')).toBe(null);
    expect(RATE_LIMITS.admin.limit).toBeGreaterThan(RATE_LIMITS.auth.limit);
  });
});
