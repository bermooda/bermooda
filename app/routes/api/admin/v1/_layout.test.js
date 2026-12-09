import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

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

await mockModule(
  '#/core/api-keys/index.server.js',
  {
    validateApiKey: fn(),
  },
  { actual: true }
);

await mockModule(
  '#/core/audit/index.server.js',
  {
    recordApiKeyAudit: fn(),
  },
  { actual: true }
);

await mockModule(
  '#/core/subscriptions/index.server.js',
  {
    createSubscriptionPlan: fn(),
    parseCreatePlanInput: fn((body) => body),
    updateSubscriptionPlan: fn(),
  },
  { actual: true }
);

const { validateApiKey } = await import('#/core/api-keys/index.server.js');
const { recordApiKeyAudit } = await import('#/core/audit/index.server.js');
const { createSubscriptionPlan, updateSubscriptionPlan } =
  await import('#/core/subscriptions/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const API_KEY = { id: 'key-1', label: 'Test', scopes: ['admin'] };
const AUTH = { Authorization: 'Bearer berm_test' };

beforeEach(() => {
  clearAllMocks();
});

describe('/api/admin/v1/*', () => {
  it('answers 401 without an API key, behind the admin API rate limit', async () => {
    validateApiKey.mockRejectedValue(
      Object.assign(new Error('API key required'), {
        code: 'KEY_REQUIRED',
        status: 401,
      })
    );

    const response = await fetchApp('/api/admin/v1/subscriptions/plans');

    expect(response.status).toBe(401);
    expect(response.headers.get('X-Test-Rate-Limit')).toBe('api-admin');
    await expect(response.json()).resolves.toEqual({
      error: 'API key required',
      code: 'KEY_REQUIRED',
    });
  });

  it('records successful mutations in the audit log', async () => {
    validateApiKey.mockResolvedValue(API_KEY);
    createSubscriptionPlan.mockResolvedValue({ id: 'plan-1' });

    const response = await fetchApp('/api/admin/v1/subscriptions/plans', {
      headers: AUTH,
      json: { name: 'Monthly' },
    });

    expect(response.status).toBe(201);
    expectCalledWith(
      recordApiKeyAudit,
      match.objectContaining({
        apiKey: API_KEY,
        action: 'api.post.subscriptions',
      })
    );
  });

  it('does not let a less specific route serve a method the URL lacks', async () => {
    validateApiKey.mockResolvedValue(API_KEY);

    // PATCH is handled by /subscriptions/plans/:id, not /subscriptions/plans.
    const response = await fetchApp('/api/admin/v1/subscriptions/plans', {
      method: 'PATCH',
      headers: AUTH,
    });

    expect(response.status).toBe(405);
    expect(updateSubscriptionPlan).not.toHaveBeenCalled();
    expect(recordApiKeyAudit).not.toHaveBeenCalled();
  });
});
