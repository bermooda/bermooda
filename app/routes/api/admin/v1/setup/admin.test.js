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
  '#/core/admin-onboarding/index.server.js',
  {
    isOnboardingAvailable: fn(),
  },
  { actual: true }
);

await mockModule(
  '#/core/setup/index.server.js',
  {
    createSetupAdmin: fn(),
  },
  { actual: true }
);

const { handleError } = await import('#/libs/error/index.server.js');
const { isOnboardingAvailable } =
  await import('#/core/admin-onboarding/index.server.js');
const { createSetupAdmin } = await import('#/core/setup/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const URL = 'http://shop.example/api/admin/v1/setup/admin';
const BODY = {
  name: 'Ada',
  email: 'ada@example.com',
  password: 'long-enough-password',
};

function post({ token, body = JSON.stringify(BODY) } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return new Request(URL, { method: 'POST', headers, body });
}

beforeEach(() => {
  clearAllMocks();
  delete process.env.SETUP_TOKEN;
  isOnboardingAvailable.mockResolvedValue(true);
  createSetupAdmin.mockResolvedValue({
    admin: { id: 'u1', email: 'ada@example.com', name: 'Ada', role: 'admin' },
  });
});

describe('POST /api/admin/v1/setup/admin', () => {
  it('uses only the setup rate-limit policy, without an API key', async () => {
    const response = await fetchApp(post());
    expect(response.headers.get('X-Test-Rate-Limit')).toBe('setup');
  });

  it('returns 405 for non-POST methods', async () => {
    const response = await fetchApp(new Request(URL, { method: 'PUT' }));
    expect(response.status).toBe(405);
  });

  it('creates the admin without a token when SETUP_TOKEN is unset', async () => {
    const response = await fetchApp(post());
    expect(response.status).toBe(201);
    expect(createSetupAdmin).toHaveBeenCalledWith(BODY);
  });

  it('requires the token when SETUP_TOKEN is set', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';

    const missing = await fetchApp(post());
    expect(missing.status).toBe(401);
    await expect(missing.json()).resolves.toMatchObject({
      code: 'SETUP_TOKEN_REQUIRED',
    });

    const wrong = await fetchApp(post({ token: 'wrong' }));
    expect(wrong.status).toBe(401);
    expect(createSetupAdmin).not.toHaveBeenCalled();

    const ok = await fetchApp(post({ token: 'shop-setup-secret' }));
    expect(ok.status).toBe(201);
    expect(createSetupAdmin).toHaveBeenCalledTimes(1);
  });

  it('returns 400 for invalid JSON', async () => {
    const response = await fetchApp(post({ body: '{not json' }));
    expect(response.status).toBe(400);
  });

  it('requires the token once onboarding is closed, also without SETUP_TOKEN', async () => {
    isOnboardingAvailable.mockResolvedValue(false);

    const response = await fetchApp(post());

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      code: 'SETUP_TOKEN_REQUIRED',
    });
    expect(createSetupAdmin).not.toHaveBeenCalled();
  });

  it('returns 409 to a valid token when onboarding is no longer available', async () => {
    process.env.SETUP_TOKEN = 'shop-setup-secret';
    isOnboardingAvailable.mockResolvedValue(false);
    createSetupAdmin.mockRejectedValue(
      Object.assign(new Error('Onboarding is not available.'), {
        code: 'ONBOARDING_UNAVAILABLE',
      })
    );

    const response = await fetchApp(post({ token: 'shop-setup-secret' }));
    expect(response.status).toBe(409);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('returns 422 with field errors and replay fields on validation failure', async () => {
    createSetupAdmin.mockRejectedValue(
      Object.assign(new Error('Validation failed.'), {
        code: 'VALIDATION_ERROR',
        errors: { password: 'Too short.' },
      })
    );

    const response = await fetchApp(post());
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toEqual({
      fieldErrors: { password: 'Too short.' },
      fields: { name: 'Ada', email: 'ada@example.com' },
    });
  });

  it('returns a generic 500 and alerts on unexpected errors', async () => {
    const err = new Error('database is locked');
    createSetupAdmin.mockRejectedValue(err);

    const response = await fetchApp(post());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({
      error: 'Internal server error',
      code: 'INTERNAL_ERROR',
    });
    expectCalledWith(
      handleError,
      err,
      match.objectContaining({ source: 'api/admin/v1/setup/admin' })
    );
  });
});
