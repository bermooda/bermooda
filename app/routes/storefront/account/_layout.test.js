import { jsx } from 'remix/component/jsx-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { components, rendered } = vi.hoisted(() => ({
  components: new Map(),
  rendered: vi.fn(),
}));

vi.mock('#/libs/auth/customer/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getCustomerSession: vi.fn(),
}));
vi.mock('#/core/storefront/layout.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadStorefrontLayout: vi.fn(),
}));
vi.mock('#/core/themes/index.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  preloadStorefrontTheme: vi.fn(),
}));
vi.mock('#/core/storefront/page-context.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadStorefrontPageContext: vi.fn(),
}));
vi.mock('#/core/themes/storefront-components/index.js', () => ({
  getStorefrontComponent: vi.fn((name) => components.get(name)),
}));
vi.mock('#/core/storefront/account.server.js', async (importOriginal) => ({
  ...(await importOriginal()),
  loadAccountDashboard: vi.fn(),
}));

import {
  customerAuth,
  getCustomerSession,
} from '#/libs/auth/customer/index.server.js';
import { loadAccountDashboard } from '#/core/storefront/account.server.js';
import { loadStorefrontLayout } from '#/core/storefront/layout.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { preloadStorefrontTheme } from '#/core/themes/index.server.js';

import { fetchApp } from '#/test/helpers/router.js';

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
  const calls = rendered.mock.calls.filter(([called]) => called === name);
  return calls.at(-1)?.[1];
}

const customer = { id: 'cust_1', email: 'ada@example.com', name: 'Ada' };

beforeEach(() => {
  vi.clearAllMocks();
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
  vi.restoreAllMocks();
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
    vi.spyOn(customerAuth.api, 'signOut').mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: [
          ['Set-Cookie', 'customer.session_token=; Path=/; Max-Age=0'],
          ['Set-Cookie', 'customer.session_data=; Path=/; Max-Age=0'],
        ],
      })
    );
  });

  it.each(['GET', 'POST'])(
    '%s signs out and redirects home with the sign-out cookies',
    async (method) => {
      const response = await fetchApp('/account/logout', {
        method,
        headers: { cookie: 'customer.session_token=tok' },
      });

      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/');
      expect(response.headers.getSetCookie()).toEqual(
        expect.arrayContaining([
          'customer.session_token=; Path=/; Max-Age=0',
          'customer.session_data=; Path=/; Max-Age=0',
          'locale=en; Path=/',
        ])
      );
      expect(customerAuth.api.signOut).toHaveBeenCalledWith(
        expect.objectContaining({ asResponse: true })
      );
      const [{ headers }] = customerAuth.api.signOut.mock.calls[0];
      expect(headers.get('cookie')).toBe('customer.session_token=tok');
    }
  );
});
