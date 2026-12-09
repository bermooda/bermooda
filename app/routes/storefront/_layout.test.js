import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const components = new Map();
const rendered = fn();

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
await mockModule('#/core/storefront/home.server.js', {
  loadHomePage: fn(),
});
await mockModule('#/core/storefront/cart.server.js', {
  loadCartPage: fn(),
  cartPageAction: fn(),
});
await mockModule(
  '#/core/storefront/checkout.server.js',
  {
    loadCheckoutPage: fn(),
    loadThankYouPage: fn(),
  },
  { actual: true }
);
await mockModule('#/core/storefront/content.server.js', {
  loadContentPage: fn(),
});

const { jsx } = await import('remix/component/jsx-runtime');
const { dataWithStatus } = await import('#/libs/error/index.server.js');
const { cartPageAction, loadCartPage } =
  await import('#/core/storefront/cart.server.js');
const { loadCheckoutPage, loadThankYouPage } =
  await import('#/core/storefront/checkout.server.js');
const { loadContentPage } = await import('#/core/storefront/content.server.js');
const { loadHomePage } = await import('#/core/storefront/home.server.js');
const { loadStorefrontLayout } =
  await import('#/core/storefront/layout.server.js');
const { loadStorefrontPageContext } =
  await import('#/core/storefront/page-context.server.js');
const { preloadStorefrontTheme } =
  await import('#/core/themes/index.server.js');
const { getStorefrontComponent } =
  await import('#/core/themes/storefront-components/index.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/**
 * A theme component that records its props and renders a marker.
 *
 * @param {string} name
 */
function testComponent(name) {
  return (handle) => () => {
    rendered(name, { ...handle.props });
    return jsx('div', {
      'data-component': name,
      'children': handle.props.children ?? name,
    });
  };
}

/** The props of the last render of theme component `name`. */
function propsOf(name) {
  const calls = rendered.mock.calls.filter(
    ({ arguments: [called] }) => called === name
  );
  return calls.at(-1)?.arguments[1];
}

/** @param {Record<string, string>} fields */
function postCart(fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp('/cart', { method: 'POST', body });
}

beforeEach(() => {
  clearAllMocks();
  components.clear();
  for (const name of ['HomePage', 'CartPage', 'NotFoundPage', 'Layout']) {
    components.set(name, testComponent(name));
  }
  preloadStorefrontTheme.mockResolvedValue('default');
  loadStorefrontLayout.mockImplementation(async ({ headers }) => {
    headers.append('Set-Cookie', 'locale=en; Path=/');
    headers.append('Set-Cookie', 'bermooda_ref=SUMMER; Path=/; HttpOnly');
    return {
      locale: 'en',
      currency: 'USD',
      messages: {},
      channel: { id: 'ch_1' },
      availableLocales: ['en'],
      availableCurrencies: ['USD'],
      menus: { main: [], footer: [], subHeader: [] },
      slotBlocks: {},
    };
  });
  loadStorefrontPageContext.mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
    themeSettings: {},
  });
});

describe('storefront pages', () => {
  it('renders the theme component with the page data, head tags and layout cookies', async () => {
    loadHomePage.mockResolvedValue({
      themeId: 'default',
      products: [{ id: 'prod_1' }],
      locale: 'en',
      jsonLd: [{ '@type': 'Organization', 'name': 'Shop' }],
      metaTags: [
        { title: 'Shop home' },
        { name: 'description', content: 'Linen and more' },
        { property: 'og:title', content: 'Shop OG' },
      ],
    });

    const response = await fetchApp('/');

    expect(response.status).toBe(200);
    expect(getStorefrontComponent).toHaveBeenCalledWith('HomePage', 'default');
    expect(propsOf('HomePage')).toEqual({
      products: [{ id: 'prod_1' }],
      locale: 'en',
      jsonLd: [{ '@type': 'Organization', 'name': 'Shop' }],
      metaTags: [
        { title: 'Shop home' },
        { name: 'description', content: 'Linen and more' },
        { property: 'og:title', content: 'Shop OG' },
      ],
    });
    const html = await response.text();
    expect(html).toContain('data-component="HomePage"');
    expect(html).toContain('<title>Shop home</title>');
    expect(html).toMatch(/<meta name="description" content="Linen and more"/);
    expect(html).toMatch(/<meta property="og:title" content="Shop OG"/);
    expect(html).toMatch(
      /<script type="application\/ld\+json">[^<]*"@type":"Organization"/
    );
    expect(response.headers.getSetCookie()).toEqual([
      'locale=en; Path=/',
      'bermooda_ref=SUMMER; Path=/; HttpOnly',
    ]);

    const [{ request, headers }] = loadStorefrontLayout.mock.calls[0].arguments;
    expect(new URL(request.url).pathname).toBe('/');
    expect(headers).toBeInstanceOf(Headers);
  });

  it('uses the page title option without meta tags', async () => {
    loadCartPage.mockResolvedValue({ themeId: 'default', cart: null });

    const response = await fetchApp('/cart');

    expect(await response.text()).toContain('<title>Cart</title>');
  });

  it('renders the theme NotFoundPage with status 404 when the page function returns 404', async () => {
    loadThankYouPage.mockResolvedValue(
      new Response('Order not found', { status: 404 })
    );

    const response = await fetchApp('/thank-you/MISSING');

    expect(response.status).toBe(404);
    expectCalledWith(
      loadThankYouPage,
      match.objectContaining({ params: { orderNumber: 'MISSING' } })
    );
    const html = await response.text();
    expect(html).toContain('data-component="NotFoundPage"');
    expect(html).toContain('<title>404 - Page Not Found</title>');
    expect(html).not.toContain('data-component="Layout"');
    expect(propsOf('NotFoundPage')).toEqual({
      locale: 'en',
      currency: 'USD',
      themeSettings: {},
    });
    expect(response.headers.getSetCookie()).toContain('locale=en; Path=/');
  });

  it('passes a redirect through with the cookies the page function added', async () => {
    loadCheckoutPage.mockImplementation(async ({ headers }) => {
      headers.append('Set-Cookie', 'checkout_session=sess_1; Path=/');
      // Response.redirect() has immutable headers.
      return Response.redirect('http://shop.test/cart', 302);
    });

    const response = await fetchApp('/checkout');

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('http://shop.test/cart');
    expect(response.headers.getSetCookie()).toEqual([
      'checkout_session=sess_1; Path=/',
      'locale=en; Path=/',
      'bermooda_ref=SUMMER; Path=/; HttpOnly',
    ]);
    expect(rendered).not.toHaveBeenCalled();
  });

  it('keeps the cookies the page function added before returning 404', async () => {
    loadThankYouPage.mockImplementation(async ({ headers }) => {
      headers.append('Set-Cookie', 'checkout_session=; Max-Age=0; Path=/');
      return new Response(null, { status: 404 });
    });

    const response = await fetchApp('/thank-you/MISSING');

    expect(response.status).toBe(404);
    expect(response.headers.getSetCookie()).toContain(
      'checkout_session=; Max-Age=0; Path=/'
    );
  });

  it('answers a missing theme component with 503', async () => {
    components.delete('HomePage');
    loadHomePage.mockResolvedValue({ themeId: 'default' });

    const response = await fetchApp('/');

    expect(response.status).toBe(503);
    const html = await response.text();
    expect(html).toContain('Storefront unavailable');
    expect(html).toContain('does not provide HomePage');
  });

  it('answers POST to a page without an action with 405', async () => {
    const response = await fetchApp('/', { method: 'POST' });

    expect(response.status).toBe(405);
    expect(loadHomePage).not.toHaveBeenCalled();
  });
});

describe('storefront page actions', () => {
  beforeEach(() => {
    loadCartPage.mockResolvedValue({
      themeId: 'default',
      cart: { id: 'cart_1' },
      currency: 'USD',
    });
  });

  it('passes a Response from the action through', async () => {
    cartPageAction.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { 'Location': '/cart', 'Set-Cookie': 'cart_token=tok_1' },
      })
    );

    const response = await postCart({ intent: 'add', variantId: 'var_1' });

    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/cart');
    expect(response.headers.getSetCookie()).toContain('cart_token=tok_1');
    expect(loadCartPage).not.toHaveBeenCalled();
    const [{ request }] = cartPageAction.mock.calls[0].arguments;
    expect((await request.formData()).get('variantId')).toBe('var_1');
  });

  it('re-renders the page with plain action data as actionData', async () => {
    cartPageAction.mockResolvedValue({ error: 'Missing variant' });

    const response = await postCart({ intent: 'add' });

    expect(response.status).toBe(200);
    expect(propsOf('CartPage')).toEqual({
      cart: { id: 'cart_1' },
      currency: 'USD',
      actionData: { error: 'Missing variant' },
    });
    expect(response.headers.getSetCookie()).toContain('locale=en; Path=/');
  });

  it('re-renders a dataWithStatus() result with its status and data as actionData', async () => {
    cartPageAction.mockResolvedValue(
      dataWithStatus({ error: 'Could not update cart.' }, 400)
    );

    const response = await postCart({ intent: 'update' });

    expect(response.status).toBe(400);
    expect(propsOf('CartPage')).toMatchObject({
      actionData: { error: 'Could not update cart.' },
    });
  });

  it('keeps the cookies the action added, with a Response or a re-render', async () => {
    cartPageAction.mockImplementation(async ({ headers }) => {
      headers.append('Set-Cookie', 'cart_token=tok_2; Path=/');
      return { error: 'Missing variant' };
    });

    const rerendered = await postCart({ intent: 'add' });

    expect(rerendered.status).toBe(200);
    expect(rerendered.headers.getSetCookie()).toContain(
      'cart_token=tok_2; Path=/'
    );

    cartPageAction.mockImplementation(async ({ headers }) => {
      headers.append('Set-Cookie', 'cart_token=tok_3; Path=/');
      return Response.redirect('http://shop.test/cart', 303);
    });

    const redirected = await postCart({ intent: 'add', variantId: 'var_1' });

    expect(redirected.status).toBe(303);
    expect(redirected.headers.getSetCookie()).toContain(
      'cart_token=tok_3; Path=/'
    );
  });

  it('renders NotFoundPage when the re-render load returns 404', async () => {
    cartPageAction.mockResolvedValue({ error: 'No cart' });
    loadCartPage.mockResolvedValue(new Response(null, { status: 404 }));

    const response = await postCart({ intent: 'remove' });

    expect(response.status).toBe(404);
    expect(await response.text()).toContain('data-component="NotFoundPage"');
  });
});

describe('unknown storefront URLs', () => {
  it('sends a single-segment path to the CMS page handler', async () => {
    loadContentPage.mockResolvedValue(
      new Response('Page not found', { status: 404 })
    );

    const response = await fetchApp('/no-such-page');

    expect(response.status).toBe(404);
    expectCalledWith(
      loadContentPage,
      match.objectContaining({ params: { slug: 'no-such-page' } })
    );
    expect(response.headers.get('X-Not-Found')).toBeNull();
    expect(await response.text()).toContain('data-component="NotFoundPage"');
  });

  it('leaves deeper unknown paths to the not-found handler', async () => {
    const response = await fetchApp('/no/such/page');

    expect(response.status).toBe(404);
    expect(response.headers.get('X-Not-Found')).toBe('storefront');
    expect(loadContentPage).not.toHaveBeenCalled();
  });
});
