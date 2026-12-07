import { describe, expect, it } from 'vitest';

import {
  toReactRouterJson,
  toReactRouterResult,
} from '#/core/storefront/react-router.server';

describe('toReactRouterResult', () => {
  it('returns page data and redirects', () => {
    const data = { themeId: 'default' };
    const redirect = new Response(null, {
      status: 302,
      headers: { Location: '/cart' },
    });

    expect(toReactRouterResult(data)).toBe(data);
    expect(toReactRouterResult(null)).toBeNull();
    expect(toReactRouterResult(redirect)).toBe(redirect);
  });

  it('throws error responses to the error boundary', () => {
    const notFound = new Response('Not found', { status: 404 });

    expect(() => toReactRouterResult(notFound)).toThrow(notFound);
  });
});

describe('toReactRouterJson', () => {
  const request = new Request('http://shop.test/thank-you/1001');

  it('returns the data as JSON with the headers the page function set', async () => {
    const response = await toReactRouterJson(
      async ({ params, headers }) => {
        headers.append('Set-Cookie', 'checkout=; Max-Age=0');
        return { orderNumber: params?.orderNumber };
      },
      { request, params: { orderNumber: '1001' } }
    );

    expect(response.headers.get('Set-Cookie')).toBe('checkout=; Max-Age=0');
    expect(await response.json()).toEqual({ orderNumber: '1001' });
  });

  it('passes redirects through and throws error responses', async () => {
    const redirect = new Response(null, {
      status: 302,
      headers: { Location: '/cart' },
    });
    const notFound = new Response('Not found', { status: 404 });

    await expect(
      toReactRouterJson(async () => redirect, { request })
    ).resolves.toBe(redirect);
    await expect(
      toReactRouterJson(async () => notFound, { request })
    ).rejects.toBe(notFound);
  });
});
