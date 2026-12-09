// Tests for admin API key middleware behavior.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/api-keys/index.server.js', {
  validateApiKey: fn(),
  apiKeyCanAccessAdminApi: fn((scopes) =>
    (scopes ?? []).some((s) => s === 'admin' || s.includes(':'))
  ),
  apiKeySatisfiesScope: fn((scopes, required) => {
    if ((scopes ?? []).includes(required)) return true;
    if (required === 'storefront') return false;
    return (scopes ?? []).includes('admin');
  }),
});

const { apiKeyCanAccessAdminApi, validateApiKey } =
  await import('#/core/api-keys/index.server.js');
const { adminApiKeyContext, adminApiKeyMiddleware, requireAdminApiScope } =
  await import('#/core/api-keys/middleware.server.js');

/**
 * Runs a middleware the way the router does.
 *
 * @param {Function} middleware
 * @param {Record<string, string>} [headers]
 * @param {object} [apiKey] value already in `adminApiKeyContext`
 */
async function run(middleware, headers = {}, apiKey) {
  const values = new Map(apiKey ? [[adminApiKeyContext, apiKey]] : []);
  const context = {
    request: new Request('http://localhost:3000/api/admin/v1/products', {
      headers,
    }),
    get: (key) => values.get(key),
    set: fn((key, value) => values.set(key, value)),
  };
  const next = fn(async () => new Response('handler'));
  const response = await middleware(context, next);
  return { response, context, next };
}

describe('adminApiKeyMiddleware', () => {
  beforeEach(() => {
    clearAllMocks();
    apiKeyCanAccessAdminApi.mockImplementation((scopes) =>
      (scopes ?? []).some((s) => s === 'admin' || String(s).includes(':'))
    );
  });

  it('answers 401 when the API key is missing', async () => {
    validateApiKey.mockRejectedValue(
      Object.assign(new Error('API key required'), {
        code: 'KEY_REQUIRED',
        status: 401,
      })
    );

    const { response, context, next } = await run(adminApiKeyMiddleware);

    expect(response.status).toBe(401);
    const body = await response.json();
    expect(body).toEqual({ error: 'API key required', code: 'KEY_REQUIRED' });
    expect(context.set).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('sets adminApiKeyContext when the API key is valid', async () => {
    const apiKey = { id: 'key-1', label: 'Test', scopes: ['admin'] };
    validateApiKey.mockResolvedValue(apiKey);

    const { response, context, next } = await run(adminApiKeyMiddleware, {
      Authorization: 'Bearer berm_testkey',
    });

    await expect(response.text()).resolves.toBe('handler');
    expect(validateApiKey).toHaveBeenCalledWith('berm_testkey', []);
    expect(apiKeyCanAccessAdminApi).toHaveBeenCalledWith(['admin']);
    expect(context.set).toHaveBeenCalledWith(adminApiKeyContext, apiKey);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('answers 403 when the key cannot access the Admin API', async () => {
    const apiKey = { id: 'key-2', label: 'SF', scopes: ['storefront'] };
    validateApiKey.mockResolvedValue(apiKey);
    apiKeyCanAccessAdminApi.mockReturnValue(false);

    const { response, context, next } = await run(adminApiKeyMiddleware, {
      Authorization: 'Bearer berm_sf',
    });

    expect(response.status).toBe(403);
    expect(context.set).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });
});

describe('requireAdminApiScope', () => {
  it('calls the handler when the key has the scope', async () => {
    const { response, next } = await run(
      requireAdminApiScope('media:read'),
      {},
      { id: 'key-3', scopes: ['media:read'] }
    );

    await expect(response.text()).resolves.toBe('handler');
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('answers 403 when the key lacks the scope', async () => {
    const { response, next } = await run(
      requireAdminApiScope('media:write'),
      {},
      { id: 'key-4', scopes: ['media:read'] }
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      error: 'Insufficient scope',
      code: 'INSUFFICIENT_SCOPE',
    });
    expect(next).not.toHaveBeenCalled();
  });
});
