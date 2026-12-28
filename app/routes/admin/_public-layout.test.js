import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const api = {
  getSession: fn(),
  signInEmail: fn(),
  signOut: fn(),
  requestPasswordReset: fn(),
  resetPassword: fn(),
};

await mockModule(
  '#/core/admin-onboarding/index.server.js',
  {
    resolveAdminEntryMode: fn(),
    createFirstAdmin: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/libs/rate-limit.server.js',
  {
    rateLimitMiddleware: () => (_context, next) => next(),
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  {
    adminAuth: { api },
  },
  { actual: true }
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    // The core English catalog, without the theme and plugin overlays (which
    // read settings from the database).
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);

const { createFirstAdmin, resolveAdminEntryMode } =
  await import('#/core/admin-onboarding/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {string} path @param {Record<string, string>} fields */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp(path, { method: 'POST', body });
}

/** A Better Auth response with a session cookie. */
function authResponse(body, init = {}) {
  const response = Response.json(body, init);
  response.headers.append('Set-Cookie', 'bermooda_admin_session=abc; Path=/');
  return response;
}

beforeEach(() => {
  clearAllMocks();
  api.getSession.mockResolvedValue(null);
  resolveAdminEntryMode.mockResolvedValue('login');
});

describe('/admin', () => {
  it('sends signed-in admins to the dashboard', async () => {
    api.getSession.mockResolvedValue({ user: { id: 'u1' } });
    const response = await fetchApp('/admin');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/dashboard');
  });

  it('renders the sign-in form, not indexed, with the onboarded notice', async () => {
    const response = await fetchApp('/admin?onboarded=1');
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(html).toContain('name="_intent" value="login"');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
    expect(html).toContain('bg-success/10');
  });

  it('renders the onboarding form before the first admin exists', async () => {
    resolveAdminEntryMode.mockResolvedValue('onboarding');
    const html = await (await fetchApp('/admin')).text();
    expect(html).toContain('name="_intent" value="onboard"');
    expect(html).toContain('id="ob-confirm-password"');
  });

  it('signs in and redirects to an admin returnTo with the session cookie', async () => {
    api.signInEmail.mockResolvedValue(authResponse({ redirect: false }));
    const response = await post('/admin?returnTo=/admin/orders', {
      _intent: 'login',
      email: 'a@example.com',
      password: 'secret',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/orders');
    expect(response.headers.get('Set-Cookie')).toContain(
      'bermooda_admin_session=abc'
    );
    expectCalledWith(
      api.signInEmail,
      match.objectContaining({
        asResponse: true,
        body: match.objectContaining({ email: 'a@example.com' }),
      })
    );
  });

  it('ignores a returnTo outside the admin', async () => {
    api.signInEmail.mockResolvedValue(authResponse({}));
    const response = await post('/admin?returnTo=https://evil.test', {
      _intent: 'login',
      email: 'a@example.com',
      password: 'secret',
    });
    expect(response.headers.get('Location')).toBe('/admin/dashboard');
  });

  it('sends two-factor accounts to /admin/verify-2fa', async () => {
    api.signInEmail.mockResolvedValue(
      authResponse({ twoFactorRedirect: true })
    );
    const response = await post('/admin', {
      _intent: 'login',
      email: 'a@example.com',
      password: 'secret',
    });
    expect(response.headers.get('Location')).toBe('/admin/verify-2fa');
    expect(response.headers.get('Set-Cookie')).toBeTruthy();
  });

  it('re-renders the form with the error and the email', async () => {
    api.signInEmail.mockResolvedValue(
      Response.json({ message: 'Invalid email or password' }, { status: 401 })
    );
    const response = await post('/admin', {
      _intent: 'login',
      email: 'a@example.com',
      password: 'wrong',
    });
    const html = await response.text();
    expect(response.status).toBe(401);
    expect(html).toContain('Invalid email or password');
    expect(html).toContain('value="a@example.com"');
  });

  it('creates the first admin', async () => {
    resolveAdminEntryMode.mockResolvedValue('onboarding');
    createFirstAdmin.mockResolvedValue(undefined);
    const response = await post('/admin', {
      _intent: 'onboard',
      name: 'Ada',
      email: 'ada@example.com',
      password: 'password123',
      confirmPassword: 'password123',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin?onboarded=1');
  });

  it('answers other methods with 405', async () => {
    const response = await fetchApp('/admin', { method: 'PUT' });
    expect(response.status).toBe(405);
  });
});

describe('/admin/login', () => {
  it('redirects to /admin and keeps returnTo', async () => {
    const response = await fetchApp('/admin/login?returnTo=/admin/orders');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      '/admin?returnTo=%2Fadmin%2Forders'
    );
  });
});

describe('/admin/logout', () => {
  it('signs out and passes the expired cookies on', async () => {
    api.signOut.mockResolvedValue(authResponse({ success: true }));
    const response = await fetchApp('/admin/logout');
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/login');
    expect(response.headers.get('Set-Cookie')).toBeTruthy();
  });

  it('still redirects when sign-out fails', async () => {
    api.signOut.mockRejectedValue(new Error('down'));
    const response = await post('/admin/logout', {});
    expect(response.headers.get('Location')).toBe('/admin/login');
  });
});

describe('/admin/forgot-password', () => {
  it('shows the sent message whether or not the account exists', async () => {
    api.requestPasswordReset.mockRejectedValue(new Error('no such user'));
    const html = await (
      await post('/admin/forgot-password', { email: 'x@example.com' })
    ).text();
    expect(html).toContain('bg-success/10');
  });
});

describe('/admin/reset-password', () => {
  it('shows the failure without a token', async () => {
    const html = await (await fetchApp('/admin/reset-password')).text();
    expect(html).toContain('Invalid or missing token');
  });

  it('shows a mismatch under the fields', async () => {
    const response = await post('/admin/reset-password?token=t', {
      token: 't',
      password: 'abcdefgh1',
      confirmPassword: 'abcdefgh2',
    });
    const html = await response.text();
    expect(response.status).toBe(400);
    // The field announces its error.
    expect(html).toMatch(/<p id="password-error" class="text-danger /);
    expect(html).toMatch(
      /<input[^>]*id="confirmPassword"[^>]*aria-describedby="password-error"/
    );
    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it('sets the new password', async () => {
    api.resetPassword.mockResolvedValue({ status: true });
    const html = await (
      await post('/admin/reset-password?token=t', {
        token: 't',
        password: 'abcdefgh1',
        confirmPassword: 'abcdefgh1',
      })
    ).text();
    expect(api.resetPassword).toHaveBeenCalledWith({
      body: { token: 't', newPassword: 'abcdefgh1' },
    });
    expect(html).toContain('bg-success/10');
  });

  it('shows an unknown token as invalid or expired', async () => {
    api.resetPassword.mockRejectedValue(
      Object.assign(new Error('Invalid token'), {
        body: { code: 'INVALID_TOKEN' },
      })
    );
    const html = await (
      await post('/admin/reset-password?token=t', {
        token: 't',
        password: 'abcdefgh1',
        confirmPassword: 'abcdefgh1',
      })
    ).text();
    expect(html).toContain('Invalid or expired token');
  });
});

describe('/admin/verify-2fa', () => {
  it('renders the 2FA island with the auth base path', async () => {
    const html = await (await fetchApp('/admin/verify-2fa')).text();
    expect(html).toContain('/admin/auth');
    expect(html).toContain('id="otp-0"');
  });
});
