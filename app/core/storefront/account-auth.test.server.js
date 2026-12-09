// app/core/storefront/account-auth.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule } from '#/test/helpers/mock.js';

const api = {
  signInEmail: fn(),
  signUpEmail: fn(),
  requestPasswordReset: fn(),
  resetPassword: fn(),
  signOut: fn(),
};
await mockModule('#/libs/auth/customer/index.server.js', {
  customerAuth: { api },
  getCustomerSession: fn(),
});
await mockModule('#/core/storefront/page-context.server.js', {
  loadStorefrontPageContext: fn().mockResolvedValue({ themeId: 'default' }),
  parseReturnTo: fn(
    (formData, fallback) => formData.get('returnTo')?.toString() || fallback
  ),
});

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const {
  forgotPasswordPageAction,
  loadForgotPasswordPage,
  loadLoginPage,
  loadRegisterPage,
  loadResetPasswordPage,
  loginPageAction,
  registerPageAction,
  resetPasswordPageAction,
  signOutCustomer,
} = await import('#/core/storefront/account-auth.server.js');

/** @param {string} path */
const get = (path) => new Request(`http://shop.test${path}`);

/**
 * @param {string} path
 * @param {Record<string, string>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return new Request(`http://shop.test${path}`, { method: 'POST', body });
}

/** A Better Auth response with a session cookie. */
function ok() {
  const response = new Response('{}', { status: 200 });
  response.headers.append('Set-Cookie', 'session=abc; Path=/');
  return response;
}

/** @param {number} status @param {unknown} body */
function failed(status, body) {
  return new Response(body === undefined ? 'not json' : JSON.stringify(body), {
    status,
  });
}

beforeEach(() => {
  getCustomerSession.mockResolvedValue(null);
});

describe('account sign-in, sign-up and reset pages', () => {
  it('redirect signed-in customers to their account', async () => {
    getCustomerSession.mockResolvedValue({ user: { id: 'c1' } });

    for (const load of [loadLoginPage, loadRegisterPage]) {
      const response = await load({ request: get('/account/login') });
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/account');
    }
  });

  it('read returnTo and error from the URL', async () => {
    expect(
      await loadLoginPage({
        request: get('/account/login?returnTo=/cart&error=expired'),
      })
    ).toEqual({ themeId: 'default', returnTo: '/cart', error: 'expired' });
    expect(await loadLoginPage({ request: get('/account/login') })).toEqual({
      themeId: 'default',
      returnTo: '/account',
      error: null,
    });
    expect(
      await loadRegisterPage({ request: get('/account/register?error=x') })
    ).toEqual({ themeId: 'default', error: 'x' });
    expect(
      await loadForgotPasswordPage({
        request: get('/account/forgot-password?sent=true'),
      })
    ).toEqual({ themeId: 'default', sent: true });
    expect(
      await loadResetPasswordPage({ request: get('/account/reset-password') })
    ).toEqual({ themeId: 'default', token: '', error: null });
  });

  it('signs in and redirects to returnTo with the session cookie', async () => {
    api.signInEmail.mockResolvedValueOnce(ok());

    const response = await loginPageAction({
      request: post('/account/login', {
        email: 'a@example.com',
        password: 'secret',
        returnTo: '/cart',
      }),
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/cart');
    expect(response.headers.getSetCookie()).toEqual(['session=abc; Path=/']);
    expectCalledWith(
      api.signInEmail,
      match.objectContaining({
        body: {
          email: 'a@example.com',
          password: 'secret',
          callbackURL: '/cart',
        },
        asResponse: true,
      })
    );
  });

  it('answers the endpoint message or the status for a failed sign-in', async () => {
    api.signInEmail.mockResolvedValueOnce(
      failed(401, { message: 'Invalid email or password' })
    );
    expect(
      await loginPageAction({
        request: post('/account/login', { email: 'a@example.com' }),
      })
    ).toEqual({ error: 'Invalid email or password', email: 'a@example.com' });

    api.signInEmail.mockResolvedValueOnce(failed(500));
    expect(
      await loginPageAction({ request: post('/account/login', {}) })
    ).toEqual({ error: 'Request failed (500)', email: '' });

    api.signInEmail.mockResolvedValueOnce(failed(400, { message: '' }));
    expect(
      (await loginPageAction({ request: post('/account/login', {}) })).error
    ).toBe('Request failed (400)');
  });

  it('registers a customer or answers the error with the typed values', async () => {
    api.signUpEmail.mockResolvedValueOnce(ok());
    expect(
      await registerPageAction({
        request: post('/account/register', {
          name: 'Ada',
          email: 'ada@example.com',
          password: 'secret123',
        }),
      })
    ).toEqual({ success: true });

    api.signUpEmail.mockResolvedValueOnce(
      failed(422, { message: 'User already exists' })
    );
    expect(
      await registerPageAction({
        request: post('/account/register', {
          name: 'Ada',
          email: 'ada@example.com',
        }),
      })
    ).toEqual({
      error: 'User already exists',
      name: 'Ada',
      email: 'ada@example.com',
    });
  });

  it('requests a reset email with the reset page as redirect', async () => {
    api.requestPasswordReset.mockResolvedValueOnce(ok());
    expect(
      await forgotPasswordPageAction({
        request: post('/account/forgot-password', { email: 'a@example.com' }),
      })
    ).toEqual({ sent: true });
    expectCalledWith(
      api.requestPasswordReset,
      match.objectContaining({
        body: {
          email: 'a@example.com',
          redirectTo: 'http://shop.test/account/reset-password',
        },
      })
    );

    api.requestPasswordReset.mockResolvedValueOnce(failed(429, {}));
    expect(
      await forgotPasswordPageAction({
        request: post('/account/forgot-password', { email: 'a@example.com' }),
      })
    ).toEqual({ error: 'Request failed (429)', email: 'a@example.com' });
  });

  it('resets the password when both fields match', async () => {
    expect(
      await resetPasswordPageAction({
        request: post('/account/reset-password', {
          password: 'a',
          confirmPassword: 'b',
        }),
      })
    ).toEqual({ error: 'Passwords do not match.' });
    expect(api.resetPassword).toHaveBeenCalledTimes(0);

    api.resetPassword.mockResolvedValueOnce(
      failed(400, { message: 'Invalid token' })
    );
    expect(
      await resetPasswordPageAction({
        request: post('/account/reset-password', {
          password: 'new-secret',
          confirmPassword: 'new-secret',
          token: 't1',
        }),
      })
    ).toEqual({ error: 'Invalid token' });

    api.resetPassword.mockResolvedValueOnce(ok());
    const response = await resetPasswordPageAction({
      request: post('/account/reset-password', {
        password: 'new-secret',
        confirmPassword: 'new-secret',
        token: 't1',
      }),
    });
    expect(response.headers.get('Location')).toBe('/account/login?reset=true');
    expectCalledWith(
      api.resetPassword,
      match.objectContaining({
        body: { newPassword: 'new-secret', token: 't1' },
      })
    );
  });

  it('signs out and passes the cleared cookies on', async () => {
    api.signOut.mockResolvedValueOnce(ok());

    const response = await signOutCustomer({
      request: post('/account/logout', {}),
    });

    expect(response.headers.get('Location')).toBe('/');
    expect(response.headers.getSetCookie()).toEqual(['session=abc; Path=/']);
  });
});
