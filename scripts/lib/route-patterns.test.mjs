import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import { del, get, post, route } from 'remix/routes';

import { flattenRouteMap, flattenRoutePatterns } from './route-patterns.mjs';

describe('flattenRoutePatterns', () => {
  it('joins parents, skips layouts, and keeps index routes', () => {
    const config = [
      {
        file: 'root-layout.jsx',
        children: [{ index: true }, { path: 'cart' }],
      },
      {
        path: 'admin',
        children: [{ index: true }, { path: 'products/:id' }],
      },
      { path: 'cart' },
    ];
    expect(flattenRoutePatterns(config)).toEqual([
      '/',
      '/cart',
      '/admin',
      '/admin/products/:id',
    ]);
  });
});

describe('flattenRouteMap', () => {
  it('lists each pattern of a Remix route map once, whatever its method', () => {
    const routes = route({
      health: { index: get('/health') },
      api: {
        cart: {
          create: post('/api/cart'),
          $token: {
            show: get('/api/cart/:token'),
            destroy: del('/api/cart/:token'),
          },
        },
      },
      auth: { index: '/auth/*' },
    });
    expect(flattenRouteMap(routes)).toEqual([
      '/health',
      '/api/cart',
      '/api/cart/:token',
      '/auth/*',
    ]);
  });

  it('writes a named wildcard as a param', () => {
    const routes = route({ menus: { show: get('/menus/*handle') } });
    expect(flattenRouteMap(routes)).toEqual(['/menus/:handle']);
  });
});
