import { describe, expect, it, vi } from 'vitest';

// Tags each response with the rate-limit policies it passed.
vi.mock('#/libs/rate-limit.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  rateLimitMiddleware: (policy) => async (_context, next) => {
    const response = await next();
    response.headers.append('X-Test-Rate-Limit', policy);
    return response;
  },
}));

vi.mock('#/core/setup/index.server.js', () => ({
  getSetupStatus: vi.fn(),
}));

import { getSetupStatus } from '#/core/setup/index.server.js';

import { fetchApp } from '#/test/helpers/router.js';

const URL = 'http://shop.example/api/admin/v1/setup';

describe('GET /api/admin/v1/setup', () => {
  it('uses only the setup rate-limit policy, without an API key', async () => {
    const response = await fetchApp(new Request(URL));
    expect(response.headers.get('X-Test-Rate-Limit')).toBe('setup');
  });

  it('returns the setup status snapshot', async () => {
    const setup = {
      onboardingAvailable: false,
      adminExists: true,
      adminSetupComplete: true,
      apiKeyCount: 1,
      bootstrapApiKeyAvailable: false,
      setupTokenConfigured: true,
    };
    getSetupStatus.mockResolvedValue(setup);

    const response = await fetchApp(new Request(URL));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ setup });
  });
});
