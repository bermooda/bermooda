import { describe, expect, it, vi } from 'vitest';

vi.mock('#/core/seo/index.server.js', () => ({
  buildRobotsTxt: vi.fn(async () => 'User-agent: *\nAllow: /\n'),
}));

import { buildRobotsTxt } from '#/core/seo/index.server.js';

import { fetchApp } from '#/test/helpers/router.js';

describe('GET /robots.txt', () => {
  it('serves the robots rules as cacheable text', async () => {
    const response = await fetchApp('/robots.txt');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe(
      'text/plain; charset=utf-8'
    );
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect(await response.text()).toBe('User-agent: *\nAllow: /\n');
    expect(buildRobotsTxt).toHaveBeenCalledWith(expect.any(Request));
  });
});
