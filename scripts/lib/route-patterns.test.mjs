import { describe, expect, it } from 'vitest';

import { flattenRoutePatterns } from './route-patterns.mjs';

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
