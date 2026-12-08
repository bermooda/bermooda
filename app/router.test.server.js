import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, constants as zlib } from 'node:zlib';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { sendErrorAlert, logger } = vi.hoisted(() => ({
  sendErrorAlert: vi.fn(async () => true),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('#/utils/logger.server', () => ({ default: logger }));
vi.mock('#/libs/alerting/index.server', () => ({ sendErrorAlert }));

import { BROTLI_QUALITY, createAppRouter } from '#/router';

/** @type {string} */
let clientDir;

/** Stand-in for the storefront 404 page (it reads the database). */
const notFound = () => new Response('storefront 404', { status: 404 });

beforeEach(() => {
  vi.clearAllMocks();
  clientDir = mkdtempSync(join(tmpdir(), 'bermooda-router-'));
  mkdirSync(join(clientDir, 'assets'));
  writeFileSync(join(clientDir, 'assets', 'entry-abc123.js'), 'export {};');
  writeFileSync(join(clientDir, 'favicon.svg'), '<svg/>');
});

afterEach(() => {
  rmSync(clientDir, { recursive: true, force: true });
});

describe('createAppRouter', () => {
  it('hands the admin to the fallback (React Router)', async () => {
    const fallback = vi.fn(
      (/** @type {Request} */ request) =>
        new Response(`fallback ${new URL(request.url).pathname}`)
    );
    const router = createAppRouter({ fallback, clientDir, notFound });

    for (const path of [
      '/admin/products?x=1',
      '/admin/products.data',
      '/__manifest?p=%2Fadmin',
    ]) {
      const response = await router.fetch(`http://shop.test${path}`);
      expect(await response.text(), path).toBe(
        `fallback ${new URL(path, 'http://shop.test').pathname}`
      );
    }
    expect(fallback).toHaveBeenCalledTimes(3);
  });

  it('answers every other unknown URL with the storefront 404', async () => {
    const fallback = vi.fn(() => new Response('fallback'));
    const router = createAppRouter({ fallback, clientDir, notFound });

    const response = await router.fetch('http://shop.test/some/where?x=1');

    expect(response.status).toBe(404);
    expect(await response.text()).toBe('storefront 404');
    expect(fallback).not.toHaveBeenCalled();
  });

  it('serves fingerprinted assets as immutable and other files for an hour', async () => {
    const fallback = vi.fn(() => new Response('fallback'));
    const router = createAppRouter({ fallback, clientDir });

    const asset = await router.fetch('http://shop.test/assets/entry-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers.get('cache-control')).toBe(
      'public, max-age=31536000, immutable'
    );

    const favicon = await router.fetch('http://shop.test/favicon.svg');
    expect(favicon.status).toBe(200);
    expect(favicon.headers.get('cache-control')).toBe('public, max-age=3600');

    expect(fallback).not.toHaveBeenCalled();
  });

  it('leaves static files to Vite when there is no client directory', async () => {
    const router = createAppRouter({ notFound });

    const response = await router.fetch('http://shop.test/favicon.svg');

    expect(await response.text()).toBe('storefront 404');
  });

  it('logs one access line per request', async () => {
    const router = createAppRouter({
      fallback: () => new Response('ok', { status: 201 }),
    });

    await router.fetch('http://shop.test/admin/orders?probe=1');

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringMatching(/^GET \/admin\/orders\?probe=1 201 /)
    );
  });

  it('turns a thrown error into a generic 500, logged and alerted', async () => {
    const router = createAppRouter({
      fallback: () => {
        throw new Error('secret database detail');
      },
    });

    const response = await router.fetch('http://shop.test/admin/orders');

    expect(response.status).toBe(500);
    expect(await response.text()).toBe('Internal Server Error');
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'GET /admin/orders' }),
      'Unhandled request error'
    );
    expect(sendErrorAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'secret database detail',
        source: 'GET /admin/orders',
      })
    );
  });

  it('answers admin URLs with the 404 page when there is no fallback', async () => {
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
    const fallback = vi.fn(() => new Response('fallback', { status: 404 }));
    const router = createAppRouter({ fallback, notFound });

    const entry = await router.fetch(
      'http://shop.test/_assets/app/ui/public/entry.js'
    );
    expect(entry.status).toBe(200);
    expect(entry.headers.get('content-type')).toMatch(/javascript/);
    expect(await entry.text()).toContain('/_assets/npm/');
    expect(fallback).not.toHaveBeenCalled();

    for (const path of [
      '/_assets/app/assets.server.js',
      '/_assets/app/ui/page.server.jsx',
      '/_assets/app/ui/public/cx.test.js',
      '/_assets/app/core/settings/index.server.js',
    ]) {
      const denied = await router.fetch(`http://shop.test${path}`);
      expect(denied.status, path).toBe(404);
    }
    expect(fallback).not.toHaveBeenCalled();
  });

  it('shows browsers the error page instead of the plain-text 500', async () => {
    const router = createAppRouter({
      fallback: () => {
        throw new Error('secret database detail');
      },
    });

    const response = await router.fetch(
      new Request('http://shop.test/admin/orders', {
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
    expect(sendErrorAlert).toHaveBeenCalledOnce();
  });

  it('shows the error message and stack in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    try {
      const router = createAppRouter({
        fallback: () => {
          throw new Error('broken <loader>');
        },
      });

      const response = await router.fetch(
        new Request('http://shop.test/admin/orders', {
          headers: { Accept: 'text/html' },
        })
      );

      const html = await response.text();
      expect(html).toContain('<h1>Oops!</h1><p>broken &lt;loader&gt;</p>');
      expect(html).toContain('<pre class="w-full overflow-x-auto p-4"><code>');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('falls back to plain text when the error page itself fails', async () => {
    const page = await import('#/ui/page.server');
    const spy = vi
      .spyOn(page, 'renderErrorPage')
      .mockRejectedValue(new Error('render failed'));
    try {
      const router = createAppRouter({
        fallback: () => {
          throw new Error('boom');
        },
      });
      const response = await router.fetch(
        new Request('http://shop.test/admin/orders', {
          headers: { Accept: 'text/html' },
        })
      );
      expect(response.status).toBe(500);
      expect(await response.text()).toBe('Internal Server Error');
    } finally {
      spy.mockRestore();
    }
  });

  it('compresses large text responses', async () => {
    const router = createAppRouter({
      fallback: () =>
        new Response('x'.repeat(4096), {
          headers: { 'Content-Type': 'text/html', 'Content-Length': '4096' },
        }),
    });

    const response = await router.fetch(
      new Request('http://shop.test/', {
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
      fallback: () =>
        new Response(body, {
          headers: {
            'Content-Type': 'text/javascript',
            'Content-Length': String(Buffer.byteLength(body)),
          },
        }),
    });

    const response = await router.fetch(
      new Request('http://shop.test/admin/app.js', {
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
