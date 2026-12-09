import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

const buildRobotsTxt = fn(async () => 'User-agent: *\nAllow: /\n');
await mockModule('#/core/seo/index.server.js', { buildRobotsTxt });

const { fetchApp } = await import('#/test/helpers/router.js');

describe('GET /robots.txt', () => {
  it('serves the robots rules as cacheable text', async () => {
    const response = await fetchApp('/robots.txt');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(
      'text/plain; charset=utf-8'
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await response.text()).toBe('User-agent: *\nAllow: /\n');
    expect(buildRobotsTxt).toHaveBeenCalledTimes(1);
    expect(buildRobotsTxt.mock.calls[0].arguments[0]).toBeInstanceOf(Request);
  });
});
