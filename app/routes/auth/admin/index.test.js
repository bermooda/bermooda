import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';

await import('#/libs/auth/test-setup.server.js');
const { adminAuth } = await import('#/libs/auth/admin/index.server.js');
const { checkRateLimit } = await import('#/libs/rate-limit.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

describe('/admin/auth/*', () => {
  it('answers every method with the admin Better Auth handler', async () => {
    adminAuth.handler.mockResolvedValue(Response.json({ session: null }));

    const get = await fetchApp('/admin/auth/get-session');
    const post = await fetchApp('/admin/auth/sign-in/email', {
      json: { email: 'a@example.com', password: 'x' },
    });

    await expect(get.json()).resolves.toEqual({ session: null });
    expect(post.status).toBe(200);
    const [request] = adminAuth.handler.mock.calls[1].arguments;
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/admin/auth/sign-in/email');
  });

  it('applies the auth rate limit first', async () => {
    adminAuth.handler.mockResolvedValue(new Response(null, { status: 204 }));

    await fetchApp('/admin/auth/get-session');

    expectCalledWith(checkRateLimit, match.any(Request), 'auth');
  });
});
