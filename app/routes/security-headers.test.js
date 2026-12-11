// Security response headers (`securityHeaders` and the frame protection of
// `contentSecurityPolicy` in app/router.js), through the whole router. The
// policy itself is tested in content-security-policy.test.js.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { createRouter } from 'remix/router';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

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
await mockModule('#/core/seo/index.server.js', {
  buildRobotsTxt: fn(async () => 'User-agent: *\n'),
});

const { SECURITY_HEADERS, STRICT_TRANSPORT_SECURITY, securityHeaders } =
  await import('#/router.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/** @param {Response} response */
function expectSecurityHeaders(response) {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    expect(response.headers.get(name), name).toBe(value);
  }
}

/** @param {Response} response */
function expectNotFrameable(response) {
  expect(response.headers.get('X-Frame-Options')).toBe('DENY');
  expect(response.headers.get('Content-Security-Policy')).toBe(
    "frame-ancestors 'none'"
  );
}

beforeEach(() => {
  clearAllMocks();
  api.getSession.mockResolvedValue(null);
});

describe('security headers', () => {
  it('are sent on storefront, asset, static file and API responses', async () => {
    const responses = {
      'storefront 404': await fetchApp('/no/where'),
      'robots.txt': await fetchApp('/robots.txt'),
      'island script': await fetchApp('/_assets/app/ui/public/entry.js'),
      'public/ file': await fetchApp('/favicon.svg'),
      'storefront API': await fetchApp('/api/v1/catalog/nope'),
      'admin API': await fetchApp('/api/admin/v1/products'),
      'cross-origin 403': await fetchApp('/products/linen-shirt', {
        method: 'POST',
        headers: { 'Sec-Fetch-Site': 'cross-site' },
      }),
    };

    expect(responses['island script'].status).toBe(200);
    expect(responses['public/ file'].status).toBe(200);
    expect(responses['admin API'].status).toBe(401);
    expect(responses['cross-origin 403'].status).toBe(403);
    for (const [name, response] of Object.entries(responses)) {
      expectSecurityHeaders(response);
      // Catalog pages may be framed, and responses that are not HTML get no
      // CSP.
      expect(response.headers.get('X-Frame-Options'), name).toBe(null);
      expect(response.headers.get('Content-Security-Policy'), name).toBe(null);
      expect(response.headers.get('Strict-Transport-Security'), name).toBe(
        null
      );
    }
  });

  it('keep admin pages out of frames', async () => {
    const signIn = await fetchApp('/admin');
    expect(signIn.status).toBe(200);
    expectSecurityHeaders(signIn);
    expectNotFrameable(signIn);

    const notFound = await fetchApp('/admin/nowhere');
    expect(notFound.status).toBe(404);
    expectNotFrameable(notFound);
  });

  it('send X-Frame-Options, but no CSP, on admin responses that are not HTML', async () => {
    const redirect = await fetchApp('/admin/dashboard');
    expect(redirect.status).toBe(302);
    expectSecurityHeaders(redirect);
    expect(redirect.headers.get('X-Frame-Options')).toBe('DENY');
    expect(redirect.headers.get('Content-Security-Policy')).toBe(null);
  });

  it('do not treat other paths starting with /admin as the admin', async () => {
    const response = await fetchApp('/administrator/where');
    expect(response.headers.get('X-Not-Found')).toBe('storefront');
    expect(response.headers.get('X-Frame-Options')).toBe(null);
    expect(response.headers.get('Content-Security-Policy')).toBe(null);
  });

  it('include HSTS for requests that came over HTTPS', async () => {
    const response = await fetchApp(new Request('https://shop.test/no/where'));
    expectSecurityHeaders(response);
    expect(response.headers.get('Strict-Transport-Security')).toBe(
      STRICT_TRANSPORT_SECURITY
    );
  });
});

describe('securityHeaders', () => {
  /** @param {string} baseUrl */
  function routerFor(baseUrl) {
    const router = createRouter({
      middleware: [securityHeaders({ baseUrl })],
    });
    router.get('/', () => new Response('ok'));
    return router;
  }

  it('sends HSTS when baseUrl is https, behind a TLS proxy', async () => {
    const response = await routerFor('https://shop.example').fetch(
      'http://localhost:3000/'
    );
    expect(response.headers.get('Strict-Transport-Security')).toBe(
      STRICT_TRANSPORT_SECURITY
    );
  });

  it('sends no HSTS for an http baseUrl over plain HTTP', async () => {
    const response = await routerFor('http://localhost:3000').fetch(
      'http://localhost:3000/'
    );
    expect(response.headers.get('Strict-Transport-Security')).toBe(null);
    expectSecurityHeaders(response);
  });
});
