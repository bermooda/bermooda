import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

// Tags each response with the rate-limit policies it passed.
await mockModule(
  '#/libs/rate-limit.server.js',
  {
    rateLimitMiddleware: (policy) => async (_context, next) => {
      const response = await next();
      response.headers.append('X-Test-Rate-Limit', policy);
      return response;
    },
  },
  { actual: true }
);

await mockModule('#/core/setup/index.server.js', {
  getSetupStatus: fn(),
});

const { getSetupStatus } = await import('#/core/setup/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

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
