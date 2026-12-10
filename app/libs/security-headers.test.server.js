import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { createRouter } from 'remix/router';

import { responseHeaders } from '#/libs/security-headers.server.js';

/** A router that adds `X-Test: <path>` and `X-Other: 1` to every response. */
function createTestRouter() {
  const router = createRouter({
    middleware: [
      responseHeaders(({ url }) => ({
        'X-Test': url.pathname,
        'X-Other': '1',
      })),
    ],
  });
  router.get('/plain', () => new Response('ok'));
  router.get(
    '/own',
    () => new Response('ok', { headers: { 'X-Test': 'own' } })
  );
  router.get('/redirect', () => Response.redirect('http://shop.test/plain'));
  return router;
}

describe('responseHeaders', () => {
  it('adds the headers to a response', async () => {
    const response = await createTestRouter().fetch('http://shop.test/plain');
    expect(response.headers.get('X-Test')).toBe('/plain');
    expect(response.headers.get('X-Other')).toBe('1');
    expect(await response.text()).toBe('ok');
  });

  it('keeps a value the handler set', async () => {
    const response = await createTestRouter().fetch('http://shop.test/own');
    expect(response.headers.get('X-Test')).toBe('own');
    expect(response.headers.get('X-Other')).toBe('1');
  });

  it('copies responses whose headers are immutable', async () => {
    const response = await createTestRouter().fetch(
      'http://shop.test/redirect'
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('http://shop.test/plain');
    expect(response.headers.get('X-Test')).toBe('/redirect');
    expect(response.headers.get('X-Other')).toBe('1');
  });

  it('adds them to the default handler’s response', async () => {
    const response = await createTestRouter().fetch('http://shop.test/nope');
    expect(response.status).toBe(404);
    expect(response.headers.get('X-Test')).toBe('/nope');
  });
});
