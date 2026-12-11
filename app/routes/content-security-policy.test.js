// The Content Security Policy (`contentSecurityPolicy()` in app/router.js)
// and its report endpoint (`POST /csp-reports`), through the whole router.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const logger = { info: fn(), error: fn(), warn: fn(), debug: fn() };
await mockModule('#/utils/logger.server.js', { default: logger });

const api = { getSession: fn() };
await mockModule(
  '#/libs/auth/admin/index.server.js',
  { adminAuth: { api } },
  { actual: true }
);
await mockModule(
  '#/core/admin-onboarding/index.server.js',
  { resolveAdminEntryMode: fn(async () => 'login') },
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
      const url = new URL('../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);

// Storefront pages render a stand-in theme component with stand-in data.
await mockModule('#/core/themes/storefront-components/index.js', {
  getStorefrontComponent: fn(() => () => () => 'page'),
});
await mockModule(
  '#/core/themes/index.server.js',
  { preloadStorefrontTheme: fn(async () => 'default') },
  { actual: true }
);
await mockModule(
  '#/core/storefront/page-context.server.js',
  { loadStorefrontPageContext: fn() },
  { actual: true }
);
await mockModule(
  '#/core/storefront/layout.server.js',
  { loadStorefrontLayout: fn() },
  { actual: true }
);
await mockModule('#/core/storefront/home.server.js', { loadHomePage: fn() });
await mockModule('#/core/storefront/cart.server.js', {
  loadCartPage: fn(),
  cartPageAction: fn(),
});
await mockModule(
  '#/core/storefront/checkout.server.js',
  { loadCheckoutPage: fn(), loadThankYouPage: fn() },
  { actual: true }
);

const { loadHomePage } = await import('#/core/storefront/home.server.js');
const { loadCartPage } = await import('#/core/storefront/cart.server.js');
const { loadCheckoutPage, loadThankYouPage } =
  await import('#/core/storefront/checkout.server.js');
const { loadStorefrontLayout } =
  await import('#/core/storefront/layout.server.js');
const { loadStorefrontPageContext } =
  await import('#/core/storefront/page-context.server.js');
const { __resetRateLimits } =
  await import('#/utils/rate-limit/index.server.js');
const { RATE_LIMITS } = await import('#/libs/rate-limit.server.js');
const { CSP_REPORT_PATH } = await import('#/router.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/**
 * The nonce of a response's report-only policy, after checking the policy.
 *
 * @param {Response} response
 */
function reportOnlyNonce(response) {
  const policy = response.headers.get('Content-Security-Policy-Report-Only');
  expect(policy).toMatch(/^default-src 'self'; /);
  expect(policy).toContain("'strict-dynamic'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain(`report-uri ${CSP_REPORT_PATH}; report-to csp`);
  expect(response.headers.get('Reporting-Endpoints')).toBe(
    `csp="${CSP_REPORT_PATH}"`
  );
  const nonce = /script-src 'nonce-([^']+)'/.exec(policy ?? '')?.[1];
  expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  expect(policy).toContain(`style-src 'self' 'nonce-${nonce}'`);
  return /** @type {string} */ (nonce);
}

/**
 * Checks that every script and module preload of the page carries `nonce`.
 *
 * @param {string} html
 * @param {string} nonce
 */
function expectScriptsWithNonce(html, nonce) {
  const tags = html.match(/<script\b[^>]*>|<link rel="modulepreload"[^>]*>/g);
  expect(tags?.length).toBeGreaterThan(3);
  for (const tag of tags ?? []) {
    // JSON data blocks (JSON-LD, island data) never run.
    if (/type="application\/(ld\+)?json"/.test(tag)) continue;
    expect(tag).toContain(` nonce="${nonce}"`);
  }
  expect(tags?.some((tag) => tag.startsWith('<script type="module"'))).toBe(
    true
  );
}

/** @param {unknown} body */
function postReport(body, contentType = 'application/reports+json') {
  return fetchApp(CSP_REPORT_PATH, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  clearAllMocks();
  __resetRateLimits();
  api.getSession.mockResolvedValue(null);
  loadStorefrontLayout.mockResolvedValue({
    locale: 'en',
    currency: 'USD',
    messages: {},
    channel: { id: 'ch_1' },
    availableLocales: ['en'],
    availableCurrencies: ['USD'],
    menus: { main: [], footer: [], subHeader: [] },
    slotBlocks: {},
  });
  loadStorefrontPageContext.mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
    themeSettings: {},
  });
  loadHomePage.mockResolvedValue({ themeId: 'default', products: [] });
  loadCartPage.mockResolvedValue({ themeId: 'default', cart: null });
  loadThankYouPage.mockResolvedValue({ themeId: 'default', order: {} });
  loadCheckoutPage.mockResolvedValue(
    new Response(null, { status: 302, headers: { Location: '/cart' } })
  );
});

describe('Content Security Policy', () => {
  it('reports pages that run scripts without the nonce, which the page stamps on its own', async () => {
    const response = await fetchApp('/');

    expect(response.status).toBe(200);
    const nonce = reportOnlyNonce(response);
    expectScriptsWithNonce(await response.text(), nonce);
    // Catalog pages may be framed: nothing is enforced.
    expect(response.headers.get('Content-Security-Policy')).toBe(null);
    expect(response.headers.get('X-Frame-Options')).toBe(null);
  });

  it('uses a new nonce for every response', async () => {
    const first = reportOnlyNonce(await fetchApp('/'));
    const second = reportOnlyNonce(await fetchApp('/'));
    expect(first).not.toBe(second);
  });

  it('keeps pages with a nonce out of shared caches', async () => {
    for (const path of ['/', '/cart', '/admin', '/admin/nowhere']) {
      const response = await fetchApp(path);
      expect(response.headers.get('Cache-Control'), path).toBe('private');
    }
  });

  it('keeps account, cart, checkout and order pages out of frames', async () => {
    for (const path of ['/cart', '/thank-you/1001']) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('Content-Security-Policy'), path).toBe(
        "frame-ancestors 'none'"
      );
      expect(response.headers.get('X-Frame-Options'), path).toBe('DENY');
      expectScriptsWithNonce(await response.text(), reportOnlyNonce(response));
    }

    // Redirects are not HTML: X-Frame-Options only.
    for (const path of ['/checkout', '/account']) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(302);
      expect(response.headers.get('X-Frame-Options'), path).toBe('DENY');
      expect(response.headers.get('Content-Security-Policy'), path).toBe(null);
    }
  });

  it('applies the policy to admin pages, which stay out of frames', async () => {
    const response = await fetchApp('/admin');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toBe(
      "frame-ancestors 'none'"
    );
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expectScriptsWithNonce(await response.text(), reportOnlyNonce(response));
  });

  it('leaves the enforced policy off pages the Remix runtime fetches, so it finds the nonce', async () => {
    const response = await fetchApp('/admin', {
      headers: { 'X-Remix-Frame': 'true' },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Security-Policy')).toBe(null);
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    expectScriptsWithNonce(await response.text(), reportOnlyNonce(response));
  });

  it('stamps the nonce on the error page', async () => {
    loadHomePage.mockRejectedValue(new Error('boom'));

    const response = await fetchApp('/', {
      headers: { Accept: 'text/html' },
    });

    expect(response.status).toBe(500);
    expectScriptsWithNonce(await response.text(), reportOnlyNonce(response));
    expect(response.headers.get('Cache-Control')).toBe('private');
  });

  it('leaves responses that are not HTML alone', async () => {
    for (const path of [
      '/robots.txt',
      '/_assets/app/ui/public/entry.js',
      '/favicon.svg',
      '/api/admin/v1/products',
    ]) {
      const response = await fetchApp(path);
      expect(
        response.headers.get('Content-Security-Policy-Report-Only'),
        path
      ).toBe(null);
      expect(response.headers.get('Reporting-Endpoints'), path).toBe(null);
      expect(response.headers.get('Cache-Control'), path).not.toBe('private');
    }
  });
});

describe('POST /csp-reports', () => {
  const violation = {
    documentURL: 'https://shop.test/account/reset-password?token=secret#top',
    referrer: 'https://mail.example/inbox?id=1',
    blockedURL: 'inline',
    effectiveDirective: 'script-src-elem',
    originalPolicy: "default-src 'self'; script-src 'nonce-abc'",
    sourceFile: 'https://shop.test/account/reset-password?token=secret',
    sample: 'alert(1)',
    disposition: 'report',
    statusCode: 200,
    lineNumber: 12,
    columnNumber: 3,
  };

  it('logs Reporting API reports (report-to) and answers 204', async () => {
    const response = await postReport([
      {
        type: 'csp-violation',
        age: 1,
        url: 'https://shop.test/',
        body: violation,
      },
      { type: 'deprecation', age: 1, url: 'https://shop.test/', body: {} },
    ]);

    expect(response.status).toBe(204);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0].arguments).toEqual([
      {
        cspViolation: {
          documentURL: 'https://shop.test/account/reset-password',
          blockedURL: 'inline',
          effectiveDirective: 'script-src-elem',
          disposition: 'report',
          sourceFile: 'https://shop.test/account/reset-password',
          lineNumber: 12,
          columnNumber: 3,
          sample: 'alert(1)',
        },
      },
      'Content Security Policy violation',
    ]);
  });

  it('logs legacy reports (report-uri)', async () => {
    const response = await postReport(
      {
        'csp-report': {
          'document-uri': 'https://shop.test/cart?coupon=X',
          'blocked-uri': 'https://evil.example/x.js?c=1',
          'violated-directive': 'script-src-elem',
          'disposition': 'report',
        },
      },
      'application/csp-report'
    );

    expect(response.status).toBe(204);
    expect(logger.warn.mock.calls[0].arguments[0]).toEqual({
      cspViolation: {
        documentURL: 'https://shop.test/cart',
        blockedURL: 'https://evil.example/x.js',
        effectiveDirective: 'script-src-elem',
        disposition: 'report',
      },
    });
  });

  it('passes the cross-origin check, which browsers may not satisfy for reports', async () => {
    const response = await fetchApp(CSP_REPORT_PATH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/reports+json',
        'Sec-Fetch-Site': 'cross-site',
        'Origin': 'https://elsewhere.example',
      },
      body: JSON.stringify([{ type: 'csp-violation', body: violation }]),
    });

    expect(response.status).toBe(204);
  });

  it('answers a body that is not a report with 400', async () => {
    expect((await postReport('not json')).status).toBe(400);
    expect((await postReport({ hello: 'world' })).status).toBe(400);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('answers GET with 405', async () => {
    const response = await fetchApp(CSP_REPORT_PATH);
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST');
  });

  it('is rate limited per client', async () => {
    const { limit } = RATE_LIMITS['csp-reports'];
    for (let i = 0; i < limit; i++) {
      expect((await postReport([])).status).toBe(204);
    }
    expect((await postReport([])).status).toBe(429);
  });
});
