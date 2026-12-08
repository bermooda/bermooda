import { beforeEach, describe, expect, it, vi } from 'vitest';

// Tags each response with the rate-limit policies it passed.
vi.mock('#/libs/rate-limit.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  rateLimitMiddleware: (policy) => async (_context, next) => {
    const response = await next();
    response.headers.append('X-Test-Rate-Limit', policy);
    return response;
  },
}));

vi.mock('#/core/api-keys/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  validateApiKey: vi.fn(),
}));

vi.mock('#/core/audit/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  recordApiKeyAudit: vi.fn(),
}));

vi.mock('#/core/subscriptions/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createSubscriptionPlan: vi.fn(),
  parseCreatePlanInput: vi.fn((body) => body),
  updateSubscriptionPlan: vi.fn(),
}));

import { validateApiKey } from '#/core/api-keys/index.server.js';
import { recordApiKeyAudit } from '#/core/audit/index.server.js';
import {
  createSubscriptionPlan,
  updateSubscriptionPlan,
} from '#/core/subscriptions/index.server.js';

import { fetchApp } from '#/test/helpers/router.js';

const API_KEY = { id: 'key-1', label: 'Test', scopes: ['admin'] };
const AUTH = { Authorization: 'Bearer berm_test' };

beforeEach(() => {
  vi.clearAllMocks();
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
    expect(recordApiKeyAudit).toHaveBeenCalledWith(
      expect.objectContaining({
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
