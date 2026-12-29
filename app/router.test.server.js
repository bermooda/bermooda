import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { brotliCompressSync, constants as zlib } from 'node:zlib';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import {
  clearAllMocks,
  fn,
  mockModule,
  stubEnv,
  unstubAllEnvs,
} from '#/test/helpers/mock.js';

const sendErrorAlert = fn(async () => true);
const logger = { info: fn(), error: fn(), warn: fn(), debug: fn() };

await mockModule('#/utils/logger.server.js', { default: logger });
await mockModule('#/libs/alerting/index.server.js', { sendErrorAlert });

// The real error page, which one test makes fail (ESM exports cannot be spied on).
const page = await import('#/ui/page.server.jsx');
const renderErrorPage = fn(page.renderErrorPage);
await mockModule('#/ui/page.server.jsx', { renderErrorPage }, { actual: true });

const { BROTLI_QUALITY, createAppRouter } = await import('#/router.js');

/** @type {string} */
let publicDir;

/** Stand-in for the storefront 404 page (it reads the database). */
const notFound = () => new Response('storefront 404', { status: 404 });

beforeEach(() => {
  clearAllMocks();
  publicDir = mkdtempSync(join(tmpdir(), 'bermooda-router-'));
  mkdirSync(join(publicDir, 'assets', 'images'), { recursive: true });
  writeFileSync(join(publicDir, 'assets', 'images', 'logo.svg'), '<svg/>');
  writeFileSync(join(publicDir, 'favicon.svg'), '<svg/>');
});

afterEach(() => {
  rmSync(publicDir, { recursive: true, force: true });
});

describe('createAppRouter', () => {
  it('answers unknown URLs with the storefront 404, admin ones with the plain one', async () => {
    const router = createAppRouter({ publicDir, notFound });

    for (const path of ['/some/where?x=1', '/some/where/else']) {
      const response = await router.fetch(`http://shop.test${path}`);
      expect(response.status, path).toBe(404);
      expect(await response.text(), path).toBe('storefront 404');
    }

    for (const path of ['/admin/nowhere?x=1', '/admin/marketing.data']) {
      const admin = await router.fetch(`http://shop.test${path}`);
      expect(admin.status, path).toBe(404);
      expect(await admin.text(), path).not.toBe('storefront 404');
    }
  });

  it('serves the files in public/ for an hour', async () => {
    const router = createAppRouter({ publicDir, notFound });

    for (const path of ['/favicon.svg', '/assets/images/logo.svg']) {
      const response = await router.fetch(`http://shop.test${path}`);
      expect(response.status, path).toBe(200);
      expect(response.headers.get('cache-control'), path).toBe(
        'public, max-age=3600'
      );
    }

    const missing = await router.fetch('http://shop.test/assets/nope.js');
    expect(await missing.text()).toBe('storefront 404');
  });

  it('logs one access line per request', async () => {
    const router = createAppRouter({
      notFound: () => new Response('ok', { status: 201 }),
    });

    await router.fetch('http://shop.test/no/where?probe=1');

    expectCalledWith(
      logger.info,
      match.stringMatching(/^GET \/no\/where\?probe=1 201 /)
    );
  });

  it('keeps the secrets of a URL out of the access log', async () => {
    const router = createAppRouter({ publicDir, notFound });

    await router.fetch('http://shop.test/thank-you/x/y?key=s3cret&page=2');

    const [line] = logger.info.mock.calls.at(-1).arguments;
    expect(line).toContain('GET /thank-you/x/y?key=[REDACTED]&page=2 404');
  });

  it('turns a thrown error into a generic 500, logged and alerted', async () => {
    const router = createAppRouter({
      notFound: () => {
        throw new Error('secret database detail');
      },
    });

    const response = await router.fetch('http://shop.test/no/where');

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('Internal Server Error');
    expectCalledWith(
      logger.error,
      match.objectContaining({ source: 'GET /no/where' }),
      'Unhandled request error'
    );
    expectCalledWith(
      sendErrorAlert,
      match.objectContaining({
        message: 'secret database detail',
        source: 'GET /no/where',
      })
    );
  });

  it('answers unknown admin URLs with the plain 404 page', async () => {
    const router = createAppRouter({ notFound });

    const response = await router.fetch(
      new Request('http://shop.test/admin/nowhere', {
        headers: { Cookie: 'theme=dark' },
      })
    );

    expect(response.status).toBe(404);
    expect(response.headers.get('content-type')).toMatch(/^text\/html/);
    const html = await response.text();
    expect(html).toMatch(/^<!DOCTYPE html><html lang="en" class="[^"]* dark">/);
    expect(html).toContain(
      '<main class="container mx-auto p-4 pt-16"><h1>404</h1><p>The requested page could not be found.</p></main>'
    );
  });

  it('serves browser modules from /_assets, never server or test files', async () => {
    const router = createAppRouter({ notFound });

    const entry = await router.fetch(
      'http://shop.test/_assets/app/ui/public/entry.js'
    );
    expect(entry.status).toBe(200);
    expect(entry.headers.get('content-type')).toMatch(/javascript/);
    expect(await entry.text()).toContain('/_assets/npm/');

    for (const path of [
      '/_assets/app/assets.server.js',
      '/_assets/app/ui/page.server.jsx',
      '/_assets/app/ui/public/cx.test.js',
      '/_assets/app/core/settings/index.server.js',
    ]) {
      const denied = await router.fetch(`http://shop.test${path}`);
      expect(denied.status, path).toBe(404);
    }
  });

  it('shows browsers the error page instead of the plain-text 500', async () => {
    const router = createAppRouter({
      notFound: () => {
        throw new Error('secret database detail');
      },
    });

    const response = await router.fetch(
      new Request('http://shop.test/no/where', {
        headers: { Accept: 'text/html,application/xhtml+xml,*/*;q=0.8' },
      })
    );

    expect(response.status).toBe(500);
    expect(response.headers.get('content-type')).toMatch(/^text\/html/);
    const html = await response.text();
    expect(html).toMatch(/^<!DOCTYPE html><html lang="en"/);
    expect(html).toContain(
      '<main class="container mx-auto p-4 pt-16"><h1>Oops!</h1><p>An unexpected error occurred.</p></main>'
    );
    expect(html).not.toContain('secret database detail');
    expect(sendErrorAlert).toHaveBeenCalledTimes(1);
  });

  it('shows the error message and stack in development', async () => {
    stubEnv('NODE_ENV', 'development');
    try {
      const router = createAppRouter({
        notFound: () => {
          throw new Error('broken <loader>');
        },
      });

      const response = await router.fetch(
        new Request('http://shop.test/no/where', {
          headers: { Accept: 'text/html' },
        })
      );

      const html = await response.text();
      expect(html).toContain('<h1>Oops!</h1><p>broken &lt;loader&gt;</p>');
      expect(html).toContain('<pre class="w-full overflow-x-auto p-4"><code>');
    } finally {
      unstubAllEnvs();
    }
  });

  it('falls back to plain text when the error page itself fails', async () => {
    renderErrorPage.mockRejectedValue(new Error('render failed'));
    try {
      const router = createAppRouter({
        notFound: () => {
          throw new Error('boom');
        },
      });
      const response = await router.fetch(
        new Request('http://shop.test/no/where', {
          headers: { Accept: 'text/html' },
        })
      );
      expect(response.status).toBe(500);
      expect(await response.text()).toBe('Internal Server Error');
    } finally {
      renderErrorPage.mockImplementation(page.renderErrorPage);
    }
  });

  it('compresses large text responses', async () => {
    const router = createAppRouter({
      notFound: () =>
        new Response('x'.repeat(4096), {
          headers: { 'Content-Type': 'text/html', 'Content-Length': '4096' },
        }),
    });

    const response = await router.fetch(
      new Request('http://shop.test/no/where', {
        headers: { 'Accept-Encoding': 'gzip' },
      })
    );

    expect(response.headers.get('content-encoding')).toBe('gzip');
  });

  it('compresses with Brotli at a fast quality, not zlib default 11', async () => {
    const body = Array.from(
      { length: 2000 },
      (_, i) => `const v${i} = ${i};`
    ).join('\n');
    const router = createAppRouter({
      notFound: () =>
        new Response(body, {
          headers: {
            'Content-Type': 'text/javascript',
            'Content-Length': String(Buffer.byteLength(body)),
          },
        }),
    });

    const response = await router.fetch(
      new Request('http://shop.test/no/where', {
        headers: { 'Accept-Encoding': 'gzip, deflate, br, zstd' },
      })
    );

    expect(response.headers.get('content-encoding')).toBe('br');
    const compressed = Buffer.from(await response.arrayBuffer());
    const params = (quality) => ({
      params: { [zlib.BROTLI_PARAM_QUALITY]: quality },
    });
    expect(compressed).toEqual(
      brotliCompressSync(body, params(BROTLI_QUALITY))
    );
    expect(compressed).not.toEqual(brotliCompressSync(body, params(11)));
  });
});

describe('cross-origin protection', () => {
  /**
   * POSTs to `path` on shop.test with the given browser headers.
   *
   * @param {string} path
   * @param {Record<string, string>} headers
   */
  function post(path, headers) {
    const router = createAppRouter({ publicDir, notFound });
    return router.fetch(
      new Request(`http://shop.test${path}`, {
        method: 'POST',
        headers,
        body: 'quantity=1',
      })
    );
  }

  it('rejects cross-site and same-site browser posts before any handler runs', async () => {
    for (const site of ['cross-site', 'same-site']) {
      for (const path of ['/cart', '/admin/settings', '/account/profile']) {
        const response = await post(path, {
          'Sec-Fetch-Site': site,
          'Origin': 'https://evil.test',
        });
        expect(response.status, `${site} ${path}`).toBe(403);
        expect(await response.text()).toBe('Forbidden: cross-origin request');
      }
    }
    expectCalledWith(
      logger.warn,
      match.objectContaining({
        reason: 'cross-origin-request',
        method: 'POST',
        path: '/cart',
        origin: 'https://evil.test',
        secFetchSite: 'cross-site',
      }),
      'Cross-origin request rejected'
    );
  });

  it('rejects an Origin of another host when the browser sends no Sec-Fetch-Site', async () => {
    const response = await post('/cart', { Origin: 'https://evil.test' });
    expect(response.status).toBe(403);
  });

  it('lets same-origin posts, direct navigation and non-browser clients through', async () => {
    for (const headers of [
      { 'Sec-Fetch-Site': 'same-origin', 'Origin': 'http://shop.test' },
      { 'Sec-Fetch-Site': 'none' },
      { Origin: 'http://shop.test' },
      {},
    ]) {
      const response = await post('/no/where', headers);
      expect(response.status, JSON.stringify(headers)).toBe(404);
      expect(await response.text()).toBe('storefront 404');
    }
  });

  it('never checks safe methods', async () => {
    const router = createAppRouter({ publicDir, notFound });
    const response = await router.fetch(
      new Request('http://shop.test/favicon.svg', {
        headers: {
          'Sec-Fetch-Site': 'cross-site',
          'Origin': 'https://evil.test',
        },
      })
    );
    expect(response.status).toBe(200);
  });

  it('trusts the configured baseUrl as an origin', async () => {
    const { getTrustedOrigins } =
      await import('#/libs/auth/shared/index.server.js');
    const [baseUrl] = getTrustedOrigins();
    const response = await post('/no/where', {
      'Sec-Fetch-Site': 'same-site',
      'Origin': new URL(baseUrl).origin,
    });
    expect(response.status).toBe(404);
  });

  it('lets payment providers post webhooks from anywhere', async () => {
    const response = await post('/webhooks/nope', {
      'Sec-Fetch-Site': 'cross-site',
      'Origin': 'https://psp.test',
    });
    expect(response.status).not.toBe(403);
  });
});
