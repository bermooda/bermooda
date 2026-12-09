import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { __resetRateLimits } from '#/utils/rate-limit/index.server.js';
import { RATE_LIMITS } from '#/libs/rate-limit.server.js';

import { fetchApp } from '#/test/helpers/router.js';

beforeEach(() => {
  __resetRateLimits();
});

describe('/api/v1/*', () => {
  it('applies the public API rate limit, also to unhandled methods', async () => {
    const put = () =>
      fetchApp('/api/v1/categories', {
        method: 'PUT',
        headers: { 'X-Forwarded-For': '203.0.113.7' },
      });
    for (let i = 0; i < RATE_LIMITS['api-public'].limit; i++) {
      expect((await put()).status).toBe(405);
    }

    const response = await put();

    expect(response.status).toBe(429);
  });

  it('answers unknown /api/v1 paths with the 404 page', async () => {
    const response = await fetchApp('/api/v1/nope');

    expect(response.status).toBe(404);
    expect(response.headers.get('X-Not-Found')).toBe('storefront');
  });
});
