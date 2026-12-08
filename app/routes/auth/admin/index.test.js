import '#/libs/auth/test-setup.server.js';
import { describe, expect, it } from 'vitest';

import { adminAuth } from '#/libs/auth/admin/index.server.js';
import { checkRateLimit } from '#/libs/rate-limit.server.js';

import { fetchApp } from '#/test/helpers/router.js';

describe('/admin/auth/*', () => {
  it('answers every method with the admin Better Auth handler', async () => {
    adminAuth.handler.mockResolvedValue(Response.json({ session: null }));

    const get = await fetchApp('/admin/auth/get-session');
    const post = await fetchApp('/admin/auth/sign-in/email', {
      json: { email: 'a@example.com', password: 'x' },
    });

    await expect(get.json()).resolves.toEqual({ session: null });
    expect(post.status).toBe(200);
    const [request] = adminAuth.handler.mock.calls[1];
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/admin/auth/sign-in/email');
  });

  it('applies the auth rate limit first', async () => {
    adminAuth.handler.mockResolvedValue(new Response(null, { status: 204 }));

    await fetchApp('/admin/auth/get-session');

    expect(checkRateLimit).toHaveBeenCalledWith(expect.any(Request), 'auth');
  });
});
