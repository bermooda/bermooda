import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, expectEqual, match } from '#/test/helpers/expect.js';
import {
  clearAllMocks,
  fn,
  mockModule,
  restoreAllMocks,
  spyOn,
} from '#/test/helpers/mock.js';

const components = new Map();
const rendered = fn();

await mockModule(
  '#/libs/auth/customer/index.server.js',
  {
    getCustomerSession: fn(),
  },
  { actual: true }
);
await mockModule('#/core/themes/storefront-components/index.js', {
  getStorefrontComponent: fn((name) => components.get(name)),
});
await mockModule(
  '#/core/themes/index.server.js',
  {
    preloadStorefrontTheme: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/storefront/page-context.server.js',
  {
    loadStorefrontPageContext: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/storefront/layout.server.js',
  {
    loadStorefrontLayout: fn(),
  },
  { actual: true }
);
await mockModule(
  '#/core/storefront/account.server.js',
  {
    loadAccountDashboard: fn(),
  },
  { actual: true }
);

const { jsx } = await import('remix/component/jsx-runtime');
const { customerAuth, getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const { loadAccountDashboard } =
  await import('#/core/storefront/account.server.js');
const { loadStorefrontLayout } =
  await import('#/core/storefront/layout.server.js');
const { loadStorefrontPageContext } =
  await import('#/core/storefront/page-context.server.js');
const { preloadStorefrontTheme } =
  await import('#/core/themes/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {string} name */
function testComponent(name) {
  return (handle) => () => {
    rendered(name, { ...handle.props });
    return jsx('div', {
      'data-component': name,
      'children': handle.props.children ?? name,
    });
  };
}

/** @param {string} name */
function propsOf(name) {
  const calls = rendered.mock.calls.filter(
    ({ arguments: [called] }) => called === name
  );
  return calls.at(-1)?.arguments[1];
}

const customer = { id: 'cust_1', email: 'ada@example.com', name: 'Ada' };

beforeEach(() => {
  clearAllMocks();
  components.clear();
  for (const name of ['AccountDashboard', 'AccountLayout', 'NotFoundPage']) {
    components.set(name, testComponent(name));
  }
  preloadStorefrontTheme.mockResolvedValue('default');
  loadStorefrontLayout.mockImplementation(async ({ headers }) => {
    headers.append('Set-Cookie', 'locale=en; Path=/');
    return { locale: 'en', currency: 'USD', messages: {} };
  });
  loadStorefrontPageContext.mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
  });
  loadAccountDashboard.mockResolvedValue({
    themeId: 'default',
    orders: [{ id: 'ord_1' }],
  });
});

afterEach(() => {
  restoreAllMocks();
});

describe('account area middleware', () => {
  it('redirects to sign-in without a customer session', async () => {
    getCustomerSession.mockResolvedValue(null);

    const response = await fetchApp('/account?tab=orders');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      `/account/login?returnTo=${encodeURIComponent('/account?tab=orders')}`
    );
    expect(response.headers.getSetCookie()).toContain('locale=en; Path=/');
    expect(loadAccountDashboard).not.toHaveBeenCalled();
    expect(rendered).not.toHaveBeenCalled();
  });

  it('wraps the page in AccountLayout and passes it the customer', async () => {
    getCustomerSession.mockResolvedValue({ user: customer });

    const response = await fetchApp('/account');

    expect(response.status).toBe(200);
    expect(propsOf('AccountDashboard')).toEqual({
      orders: [{ id: 'ord_1' }],
      customer,
    });
    expect(propsOf('AccountLayout')).toMatchObject({ customer });
    const html = await response.text();
    expect(html).toMatch(
      /data-component="AccountLayout"><div data-component="AccountDashboard"/
    );
    expect(html).toContain('<title>My Account</title>');
  });

  it('answers a missing AccountLayout with 503', async () => {
    getCustomerSession.mockResolvedValue({ user: customer });
    components.delete('AccountLayout');

    const response = await fetchApp('/account');

    expect(response.status).toBe(503);
    expect(await response.text()).toContain('does not provide AccountLayout');
  });
});

describe('/account/logout', () => {
  beforeEach(() => {
    spyOn(customerAuth.api, 'signOut').mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: [
          ['Set-Cookie', 'customer.session_token=; Path=/; Max-Age=0'],
          ['Set-Cookie', 'customer.session_data=; Path=/; Max-Age=0'],
        ],
      })
    );
  });

  for (const method of ['GET', 'POST']) {
    it(`${method} signs out and redirects home with the sign-out cookies`, async () => {
      const response = await fetchApp('/account/logout', {
        method,
        headers: { cookie: 'customer.session_token=tok' },
      });

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/');
      expectEqual(
        response.headers.getSetCookie(),
        match.arrayContaining([
          'customer.session_token=; Path=/; Max-Age=0',
          'customer.session_data=; Path=/; Max-Age=0',
          'locale=en; Path=/',
        ])
      );
      expectCalledWith(
        customerAuth.api.signOut,
        match.objectContaining({ asResponse: true })
      );
      const [{ headers }] = customerAuth.api.signOut.mock.calls[0].arguments;
      expect(headers.get('cookie')).toBe('customer.session_token=tok');
    });
  }
});
