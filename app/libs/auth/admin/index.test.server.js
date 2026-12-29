import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn } from '#/test/helpers/mock.js';

const { adminAuthTestState } = await import('#/libs/auth/test-setup.server.js');
const { adminAuthContext, adminAuthMiddleware, adminAuthHandler } =
  await import('#/libs/auth/admin/index.server.js');
const { checkRateLimit } = await import('#/libs/rate-limit.server.js');

/**
 * Runs the middleware the way the router does.
 *
 * @param {string} url
 */
async function runAdminAuthMiddleware(url) {
  const values = new Map();
  const context = {
    request: new Request(url),
    set: fn((key, value) => values.set(key, value)),
  };
  const next = fn(async () => new Response('handler'));
  const response = await adminAuthMiddleware(context, next);
  return { response, context, next, values };
}

describe('adminAuthMiddleware', () => {
  beforeEach(() => {
    adminAuthTestState.sessionImpl.mockReset();
    checkRateLimit.mockReset();
  });

  it('answers 429 from the admin rate limit before checking the session', async () => {
    const limited = new Response(null, { status: 429 });
    checkRateLimit.mockReturnValue(limited);

    const { response, context, next } = await runAdminAuthMiddleware(
      'http://localhost:3000/admin/products'
    );

    expect(response).toBe(limited);
    expect(checkRateLimit).toHaveBeenCalledWith(context.request, 'admin');
    expect(adminAuthTestState.sessionImpl).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects to the login page when getSession returns null', async () => {
    adminAuthTestState.sessionImpl.mockResolvedValue(null);

    const { response, next } = await runAdminAuthMiddleware(
      'http://localhost:3000/admin/products'
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toMatch(/^\/admin\/login/);
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects to the login page when the session has no user', async () => {
    adminAuthTestState.sessionImpl.mockResolvedValue({
      session: {},
      user: null,
    });

    const { response } = await runAdminAuthMiddleware(
      'http://localhost:3000/admin/products'
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toMatch(/^\/admin\/login/);
  });

  it('includes returnTo query param in the redirect URL', async () => {
    adminAuthTestState.sessionImpl.mockResolvedValue(null);

    const { response } = await runAdminAuthMiddleware(
      'http://localhost:3000/admin/products?page=2'
    );

    const location = response.headers.get('Location');
    expect(location).toContain('returnTo=');
    expect(decodeURIComponent(location)).toContain('/admin/products?page=2');
  });

  it('stores the user in adminAuthContext and calls the handler', async () => {
    const user = {
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin User',
      role: 'admin',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    adminAuthTestState.sessionImpl.mockResolvedValue({
      session: { id: 's1' },
      user,
    });

    const { response, next, values } = await runAdminAuthMiddleware(
      'http://localhost:3000/admin/products'
    );

    expect(await response.text()).toBe('handler');
    expect(next).toHaveBeenCalledTimes(1);
    expect(values.get(adminAuthContext)).toMatchObject({
      id: 'u1',
      email: 'admin@example.com',
      name: 'Admin User',
      role: 'admin',
    });
  });
});

describe('adminAuthHandler', () => {
  it('returns the admin auth handler response', async () => {
    const request = new Request('http://localhost:3000/admin/auth/get-session');
    const response = Response.json({ session: null });
    const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
    adminAuth.handler.mockResolvedValue(response);

    await expect(adminAuthHandler({ request })).resolves.toBe(response);
    expect(adminAuth.handler).toHaveBeenCalledWith(request);
  });
});

describe('auth isolation', () => {
  it('adminAuth and customerAuth are separate betterAuth instances', async () => {
    const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
    const { customerAuth } =
      await import('#/libs/auth/customer/index.server.js');

    expect(adminAuth).toBeDefined();
    expect(customerAuth).toBeDefined();
    expect(adminAuth).not.toBe(customerAuth);
  });

  it('admin instance uses /admin/auth base path', async () => {
    const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
    expect(adminAuth._cfg?.basePath).toBe('/admin/auth');
  });

  it('admin sessions carry the role, which clients cannot set', async () => {
    const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
    expect(adminAuth._cfg?.user?.additionalFields?.role).toMatchObject({
      type: ['admin', 'staff'],
      input: false,
    });
  });

  it('only customers can sign up, by password or with Google', async () => {
    const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
    const { customerAuth } =
      await import('#/libs/auth/customer/index.server.js');

    expect(adminAuth._cfg.emailAndPassword.disableSignUp).toBe(true);
    expect(adminAuth._cfg.socialProviders.google.disableSignUp).toBe(true);
    expect(customerAuth._cfg.emailAndPassword.disableSignUp).toBeUndefined();
    expect(customerAuth._cfg.socialProviders.google.disableSignUp).toBe(false);
  });

  it('customer instance uses /account/auth base path', async () => {
    const { customerAuth } =
      await import('#/libs/auth/customer/index.server.js');
    expect(customerAuth._cfg?.basePath).toBe('/account/auth');
  });
});

describe('sendAdminPasswordResetOrInvite', () => {
  beforeEach(async () => {
    const { resetDatabase } = await import('#/test/helpers/db.js');
    await resetDatabase();
  });

  /** A staff user with a credential account (and `password`, if given). */
  async function staffWithAccount(password) {
    const { db } = await import('#/test/helpers/db.js');
    const { Account, User } = await import('#/libs/db/schema/index.server.js');
    await db.insert(User).values({ id: 'u1', email: 'staff@example.com' });
    await db.insert(Account).values({
      accountId: 'u1',
      providerId: 'credential',
      userId: 'u1',
      password,
    });
  }

  it('queues a staff invite when the user has no credential password', async () => {
    const { queueStaffInviteEmail, queuePasswordResetEmail } =
      await import('#/emails/job.server.js');
    const { sendAdminPasswordResetOrInvite } =
      await import('#/libs/auth/admin/index.server.js');

    await staffWithAccount(null);

    const result = await sendAdminPasswordResetOrInvite({
      user: { id: 'u1', email: 'staff@example.com', name: 'Staff' },
      url: 'http://localhost:3000/admin/auth/reset-password/token',
    });

    expect(result).toBe('invite');
    expect(queueStaffInviteEmail).toHaveBeenCalledWith(
      'staff@example.com',
      'Staff',
      'http://localhost:3000/admin/auth/reset-password/token'
    );
    expect(queuePasswordResetEmail).not.toHaveBeenCalled();
  });

  it('queues a password reset when the user already has a password', async () => {
    const { queueStaffInviteEmail, queuePasswordResetEmail } =
      await import('#/emails/job.server.js');
    const { sendAdminPasswordResetOrInvite } =
      await import('#/libs/auth/admin/index.server.js');

    await staffWithAccount('hashed');
    queueStaffInviteEmail.mockClear();
    queuePasswordResetEmail.mockClear();

    const result = await sendAdminPasswordResetOrInvite({
      user: { id: 'u1', email: 'admin@example.com', name: 'Admin' },
      url: 'http://localhost:3000/admin/auth/reset-password/token',
    });

    expect(result).toBe('reset');
    expect(queuePasswordResetEmail).toHaveBeenCalledWith(
      'admin@example.com',
      'Admin',
      'http://localhost:3000/admin/auth/reset-password/token',
      { preferCustomerLocale: false }
    );
    expect(queueStaffInviteEmail).not.toHaveBeenCalled();
  });
});
