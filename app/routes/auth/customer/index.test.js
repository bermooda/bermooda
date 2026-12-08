import '#/libs/auth/test-setup.server.js';
import { describe, expect, it } from 'vitest';

import { customerAuth } from '#/libs/auth/customer/index.server.js';
import { checkRateLimit } from '#/libs/rate-limit.server.js';

import { fetchApp } from '#/test/helpers/router.js';

describe('/account/auth/*', () => {
  it('answers every method with the customer Better Auth handler', async () => {
    customerAuth.handler.mockResolvedValue(Response.json({ session: null }));

    const get = await fetchApp('/account/auth/get-session');
    const post = await fetchApp('/account/auth/sign-in/email', {
      json: { email: 'a@example.com', password: 'x' },
    });

    await expect(get.json()).resolves.toEqual({ session: null });
    expect(post.status).toBe(200);
    const [request] = customerAuth.handler.mock.calls[1];
    expect(request.method).toBe('POST');
    expect(new URL(request.url).pathname).toBe('/account/auth/sign-in/email');
  });

  it('applies the auth rate limit first', async () => {
    customerAuth.handler.mockResolvedValue(new Response(null, { status: 204 }));

    await fetchApp('/account/auth/get-session');

    expect(checkRateLimit).toHaveBeenCalledWith(expect.any(Request), 'auth');
  });
});
