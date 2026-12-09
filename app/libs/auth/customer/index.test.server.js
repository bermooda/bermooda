import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';

import { getColumns } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { fn } from '#/test/helpers/mock.js';

await import('#/libs/auth/test-setup.server.js');
const { customerAuthTestState } =
  await import('#/libs/auth/test-setup.server.js');
const { default: logger } = await import('#/utils/logger.server.js');
const customerAuthModule = await import('#/libs/auth/customer/index.server.js');
const {
  customerAuth,
  customerAuthHandler,
  customerAuthContext,
  customerAuthMiddleware,
  getCustomerSession,
  notifyCustomerRegistered,
  setOnCustomerRegistered,
} = customerAuthModule;
const { checkRateLimit } = await import('#/libs/rate-limit.server.js');

/**
 * Runs the middleware the way the router does.
 *
 * @param {string} url
 */
async function runCustomerAuthMiddleware(url) {
  const values = new Map();
  const context = {
    request: new Request(url),
    set: fn((key, value) => values.set(key, value)),
  };
  const next = fn(async () => new Response('handler'));
  const response = await customerAuthMiddleware(context, next);
  return { response, context, next, values };
}

describe('customerAuthMiddleware', () => {
  beforeEach(() => {
    customerAuthTestState.sessionImpl.mockReset();
    checkRateLimit.mockReset();
  });

  it('answers 429 from the auth rate limit before checking the session', async () => {
    const limited = new Response(null, { status: 429 });
    checkRateLimit.mockReturnValue(limited);

    const { response, context, next } = await runCustomerAuthMiddleware(
      'http://localhost:3000/account/orders'
    );

    expect(response).toBe(limited);
    expect(checkRateLimit).toHaveBeenCalledWith(context.request, 'auth');
    expect(customerAuthTestState.sessionImpl).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects to the login page when getSession returns null', async () => {
    customerAuthTestState.sessionImpl.mockResolvedValue(null);

    const { response, next } = await runCustomerAuthMiddleware(
      'http://localhost:3000/account/orders'
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toMatch(/^\/account\/login/);
    expect(next).not.toHaveBeenCalled();
  });

  it('redirects to the login page when the session has no user', async () => {
    customerAuthTestState.sessionImpl.mockResolvedValue({
      session: {},
      user: null,
    });

    const { response } = await runCustomerAuthMiddleware(
      'http://localhost:3000/account/orders'
    );

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toMatch(/^\/account\/login/);
  });

  it('includes returnTo query param in the redirect URL', async () => {
    customerAuthTestState.sessionImpl.mockResolvedValue(null);

    const { response } = await runCustomerAuthMiddleware(
      'http://localhost:3000/account/orders?page=2'
    );

    const location = response.headers.get('Location');
    expect(location).toContain('returnTo=');
    expect(decodeURIComponent(location)).toContain('/account/orders?page=2');
  });

  it('stores the user in customerAuthContext and calls the handler', async () => {
    const user = {
      id: 'c1',
      email: 'customer@example.com',
      name: 'Test Customer',
      emailVerified: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    customerAuthTestState.sessionImpl.mockResolvedValue({
      session: { id: 's1' },
      user,
    });

    const { response, next, values } = await runCustomerAuthMiddleware(
      'http://localhost:3000/account/orders'
    );

    expect(await response.text()).toBe('handler');
    expect(next).toHaveBeenCalledTimes(1);
    expect(values.get(customerAuthContext)).toMatchObject({
      id: 'c1',
      email: 'customer@example.com',
      name: 'Test Customer',
    });
  });
});

describe('customerAuthHandler', () => {
  it('returns the customer auth handler response', async () => {
    const request = new Request(
      'http://localhost:3000/account/auth/get-session'
    );
    const response = Response.json({ session: null });
    customerAuth.handler.mockResolvedValue(response);

    await expect(customerAuthHandler({ request })).resolves.toBe(response);
    expect(customerAuth.handler).toHaveBeenCalledWith(request);
  });
});

describe('customerAuth database hooks', () => {
  beforeEach(() => {
    setOnCustomerRegistered(null);
  });

  it('does not import #/core/events', () => {
    const source = readFileSync(
      new URL('./index.server.js', import.meta.url),
      'utf8'
    );
    expect(source).not.toMatch(/#\/core\/events/);
  });

  it('invokes injected onCustomerRegistered after user create hook path', async () => {
    const callback = fn();
    setOnCustomerRegistered(callback);

    const hook = customerAuth._cfg.databaseHooks.user.create.after;
    await hook({
      id: 'cust_1',
      email: 'new@example.com',
      name: 'New Customer',
    });

    expect(callback).toHaveBeenCalledWith({
      customerId: 'cust_1',
      email: 'new@example.com',
      name: 'New Customer',
    });
  });

  it('notifyCustomerRegistered maps user fields to the injected callback', async () => {
    const callback = fn();
    setOnCustomerRegistered(callback);

    await notifyCustomerRegistered({
      id: 'cust_2',
      email: 'other@example.com',
      name: null,
    });

    expect(callback).toHaveBeenCalledWith({
      customerId: 'cust_2',
      email: 'other@example.com',
      name: null,
    });
  });

  it('skips the callback when none is registered', async () => {
    await expect(
      notifyCustomerRegistered({
        id: 'cust_3',
        email: 'noop@example.com',
      })
    ).resolves.toBeUndefined();
  });
});

describe('getCustomerSession', () => {
  it('logs through the shared logger when getSession throws', async () => {
    customerAuthTestState.sessionImpl.mockRejectedValue(
      new Error('session boom')
    );

    const session = await getCustomerSession(
      new Request('http://localhost:3000/account')
    );

    expect(session).toBeNull();
    expect(logger.error).toHaveBeenCalled();
  });
});

describe('customerAuth models', () => {
  it('maps Better Auth userId to the customerId column of customer sessions and accounts', () => {
    const { customerAuthSchema } = customerAuthModule;
    for (const [key, model] of [
      ['session', 'CustomerSession'],
      ['account', 'CustomerAccount'],
    ]) {
      expect(customerAuth._cfg[key]).toMatchObject({
        modelName: model,
        fields: { userId: 'customerId' },
      });
      const columns = getColumns(customerAuthSchema[model]);
      expect(columns.customerId?.notNull).toBe(true);
      expect(columns.userId).toBe(undefined);
    }
  });
});
