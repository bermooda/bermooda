import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { createRouter } from 'remix/router';

import {
  getSocketAddress,
  setSocketAddress,
} from '#/utils/request/index.server.js';
import { bodyLimit } from '#/libs/body-limit.server.js';

/**
 * A router with a 10-byte limit whose POST /echo handler answers with what
 * it read, or the error the read failed with.
 */
function createTestRouter() {
  const router = createRouter({
    middleware: [
      bodyLimit({
        maxSize: 10,
        onReject: (_context, limit) =>
          new Response(`too large: ${limit}`, { status: 413 }),
      }),
    ],
  });
  router.post('/echo', async ({ request }) => {
    try {
      const text = await request.text();
      return new Response(`${getSocketAddress(request)} ${text}`);
    } catch (error) {
      return new Response(error.name, { status: 400 });
    }
  });
  return router;
}

describe('bodyLimit', () => {
  it('keeps the client address server.js recorded for the request', async () => {
    const request = new Request('http://shop.test/echo', {
      method: 'POST',
      body: 'small',
    });
    setSocketAddress(request, '203.0.113.7');

    const response = await createTestRouter().fetch(request);

    expect(await response.text()).toBe('203.0.113.7 small');
  });

  it('answers with onReject when the handler catches the failed read', async () => {
    const response = await createTestRouter().fetch(
      new Request('http://shop.test/echo', {
        method: 'POST',
        body: 'more than ten bytes',
      })
    );

    expect(response.status).toBe(413);
    expect(await response.text()).toBe('too large: 10');
  });
});
