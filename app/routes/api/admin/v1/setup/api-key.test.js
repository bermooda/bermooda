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

await mockModule('#/libs/error/index.server.js', {
  handleError: fn(),
});

await mockModule('#/libs/prisma.server.js', { default: {} });

await mockModule(
  '#/core/setup/index.server.js',
  {
    createBootstrapApiKey: fn(),
  },
  { actual: true }
);

const { handleError } = await import('#/libs/error/index.server.js');
const { createBootstrapApiKey } = await import('#/core/setup/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const URL = 'http://shop.example/api/admin/v1/setup/api-key';

function post({ token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['X-Setup-Token'] = token;
  return new Request(URL, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : body,
  });
}

beforeEach(() => {
  clearAllMocks();
  delete process.env.SETUP_TOKEN;
});

describe('POST /api/admin/v1/setup/api-key', () => {
  it('uses only the setup rate-limit policy, without an API key', async () => {
    const response = await fetchApp(post());
    expect(response.headers.get('X-Test-Rate-Limit')).toBe('setup');
  });

  it('returns 405 for non-POST methods', async () => {
    const response = await fetchApp(new Request(URL, { method: 'PUT' }));
    expect(response.status).toBe(405);
  });

  it('returns 401 when SETUP_TOKEN is not configured', async () => {
    const response = await fetchApp(post({ token: 'anything' }));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      code: 'SETUP_TOKEN_REQUIRED',
    });
    expect(createBootstrapApiKey).not.toHaveBeenCalled();
  });

  it('returns 401 for a wrong token', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';
    const response = await fetchApp(post({ token: 'wrong' }));
    expect(response.status).toBe(401);
    expect(createBootstrapApiKey).not.toHaveBeenCalled();
  });

  it('returns 400 for invalid JSON', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';
    const response = await fetchApp(
      post({ token: 'shop-setup-secret', body: '{not json' })
    );
    expect(response.status).toBe(400);
  });

  it('creates the key with a valid token', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';
    createBootstrapApiKey.mockResolvedValue({
      key: 'berm_raw',
      apiKey: { id: 'k1', label: 'agent' },
    });

    const response = await fetchApp(
      post({
        token: 'shop-setup-secret',
        body: JSON.stringify({ label: 'agent' }),
      })
    );

    expect(response.status).toBe(201);
    expect(createBootstrapApiKey).toHaveBeenCalledWith({ label: 'agent' });
    await expect(response.json()).resolves.toEqual({
      key: 'berm_raw',
      apiKey: { id: 'k1', label: 'agent' },
    });
  });

  for (const [code, status, expected] of [
    ['BOOTSTRAP_KEY_EXISTS', 409, 409],
    ['ADMIN_REQUIRED', 422, 422],
    ['SCOPES_INVALID', undefined, 400],
  ]) {
    it(`maps domain error ${code} to ${status}`, async () => {
      process.env.SETUP_TOKEN = 'shop-setup-secret';
      createBootstrapApiKey.mockRejectedValue(
        Object.assign(new Error(`${code} message`), { code, status })
      );

      const response = await fetchApp(
        post({ token: 'shop-setup-secret', body: '{}' })
      );

      expect(response.status).toBe(expected);
      await expect(response.json()).resolves.toEqual({
        error: `${code} message`,
        code,
      });
      expect(handleError).not.toHaveBeenCalled();
    });
  }

  it('returns a generic 500 and alerts on unexpected errors', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';
    const err = new Error('connect ECONNREFUSED 10.0.0.5:5432');
    createBootstrapApiKey.mockRejectedValue(err);

    const response = await fetchApp(
      post({ token: 'shop-setup-secret', body: '{}' })
    );

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
    expectCalledWith(
      handleError,
      err,
      match.objectContaining({ source: 'api/admin/v1/setup/api-key' })
    );
  });
});
