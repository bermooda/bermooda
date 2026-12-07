import { beforeEach, describe, expect, it } from 'vitest';

import {
  __resetPluginRoutes,
  mergePluginRoutes,
  normalizePluginRoutePath,
  registerClientRouteModules,
  registerPluginRoutes,
  resolvePluginAdminRoute,
  resolvePluginRouteDescriptor,
  resolvePluginStorefrontRoute,
} from '#/core/plugins/routes';

describe('normalizePluginRoutePath', () => {
  it('strips leading and trailing slashes and query strings', () => {
    expect(normalizePluginRoutePath('/events/?tab=recent')).toBe('events/');
    expect(normalizePluginRoutePath('')).toBe('');
  });
});

describe('resolvePluginRouteDescriptor', () => {
  const routesByPlugin = new Map([
    ['demo-plugin', [{ path: '' }, { path: 'events', Component: () => null }]],
  ]);

  it('matches exact paths and falls back to the root route', () => {
    expect(
      resolvePluginRouteDescriptor(routesByPlugin, 'demo-plugin', 'events')
    ).toEqual({
      path: 'events',
      Component: expect.any(Function),
      params: {},
    });

    expect(
      resolvePluginRouteDescriptor(routesByPlugin, 'demo-plugin', '')
    ).toEqual({ path: '', params: {} });
  });

  it('returns null when no route matches', () => {
    expect(
      resolvePluginRouteDescriptor(routesByPlugin, 'demo-plugin', 'missing')
    ).toBeNull();
  });

  it('matches :param segments and returns captured params', () => {
    const map = new Map([
      [
        'demo',
        [
          { path: 'orders/:id' },
          { path: 'orders/exact' },
          { path: 'orders/:id/edit' },
        ],
      ],
    ]);

    const match = resolvePluginRouteDescriptor(map, 'demo', 'orders/abc');
    expect(match.path).toBe('orders/:id');
    expect(match.params).toEqual({ id: 'abc' });

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'orders/exact')
    ).toMatchObject({ path: 'orders/exact', params: {} });

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'orders/abc/edit')
    ).toMatchObject({
      path: 'orders/:id/edit',
      params: { id: 'abc' },
    });
  });

  it('matches trailing * splat and uses first registered pattern', () => {
    const map = new Map([
      [
        'demo',
        [
          { path: 'files/*' },
          { path: 'files/:name/*' },
          { path: 'catch-all/*' },
        ],
      ],
    ]);

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'files/a/b/c')
    ).toMatchObject({
      path: 'files/*',
      params: { splat: 'a/b/c' },
    });

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'files/report/q1')
    ).toMatchObject({
      path: 'files/*',
      params: { splat: 'report/q1' },
    });

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'catch-all/x')
    ).toMatchObject({
      path: 'catch-all/*',
      params: { splat: 'x' },
    });
  });

  it('matches :param with trailing splat', () => {
    const map = new Map([['demo', [{ path: 'docs/:section/*' }]]]);

    expect(
      resolvePluginRouteDescriptor(map, 'demo', 'docs/api/v1/ref')
    ).toMatchObject({
      path: 'docs/:section/*',
      params: { section: 'api', splat: 'v1/ref' },
    });
  });
});

describe('plugin route registry', () => {
  beforeEach(() => {
    __resetPluginRoutes();
  });

  it('resolves registered routes per surface', () => {
    registerPluginRoutes('admin', 'demo', [{ path: 'events' }]);
    registerPluginRoutes('storefront', 'demo', [{ path: 'orders/:id' }]);

    expect(resolvePluginAdminRoute('demo', 'events')).toEqual({
      path: 'events',
      params: {},
    });
    expect(resolvePluginAdminRoute('demo', 'orders/1')).toBeNull();
    expect(resolvePluginStorefrontRoute('demo', 'orders/1')).toEqual({
      path: 'orders/:id',
      params: { id: '1' },
    });
    expect(resolvePluginStorefrontRoute('other', '')).toBeNull();
  });

  it('ignores non-array routes and replaces earlier registrations', () => {
    registerPluginRoutes('admin', 'demo', [{ path: 'a' }]);
    registerPluginRoutes('admin', 'demo', undefined);
    expect(resolvePluginAdminRoute('demo', 'a')).toMatchObject({ path: 'a' });

    registerPluginRoutes('admin', 'demo', [{ path: 'b' }]);
    expect(resolvePluginAdminRoute('demo', 'a')).toBeNull();
  });

  it('registers routes.client.js modules from a Vite glob result', () => {
    const Page = () => null;
    registerClientRouteModules({
      '/app/plugins/demo/admin/routes.client.js': {
        routes: [{ path: '', Component: Page }],
      },
      '/app/plugins/demo/storefront/routes.client.js': {
        default: [{ path: 'shop', Component: Page }],
      },
      '/app/plugins/demo/other/routes.client.js': { routes: [{ path: 'x' }] },
    });

    expect(resolvePluginAdminRoute('demo', '')).toEqual({
      path: '',
      Component: Page,
      params: {},
    });
    expect(resolvePluginStorefrontRoute('demo', 'shop')).toMatchObject({
      Component: Page,
    });
  });
});

describe('mergePluginRoutes', () => {
  const Events = () => null;
  const Order = () => null;
  const loader = async () => null;

  it('adds the Component of the client route with the same path', () => {
    expect(
      mergePluginRoutes(
        [
          { path: '/events/', loader },
          { path: 'orders/:id' },
          { path: 'raw', Component: Order },
        ],
        [
          { path: 'orders/:id', Component: Order },
          { path: 'events', Component: Events },
          { path: 'client-only', Component: Events },
        ]
      )
    ).toEqual([
      { path: '/events/', loader, Component: Events },
      { path: 'orders/:id', Component: Order },
      { path: 'raw', Component: undefined },
    ]);
  });

  it('returns undefined without server routes', () => {
    expect(
      mergePluginRoutes(undefined, [{ path: '', Component: Events }])
    ).toBeUndefined();
  });

  it('keeps server routes, without a Component, when there is no client module', () => {
    expect(
      mergePluginRoutes([{ path: '', loader, Component: Events }], undefined)
    ).toStrictEqual([{ path: '', loader, Component: undefined }]);
  });
});
