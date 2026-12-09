import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  __resetPluginRoutes,
  mergePluginRoutes,
  normalizePluginRoutePath,
  registerPluginRoutes,
  resolvePluginAdminRoute,
  resolvePluginRouteDescriptor,
  resolvePluginStorefrontRoute,
} from '#/core/plugins/routes/index.js';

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
    const events = resolvePluginRouteDescriptor(
      routesByPlugin,
      'demo-plugin',
      'events'
    );
    expect(events).toEqual({
      path: 'events',
      Component: routesByPlugin.get('demo-plugin')[1].Component,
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
});

describe('mergePluginRoutes', () => {
  const Events = () => null;
  const Order = () => null;
  const loader = async () => null;

  it('takes the Component of the client route with the same path, else its own', () => {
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
      { path: 'raw', Component: Order },
    ]);
  });

  it('returns undefined without server routes', () => {
    expect(
      mergePluginRoutes(undefined, [{ path: '', Component: Events }])
    ).toBeUndefined();
  });

  it('keeps server routes and their Components when there is no client module', () => {
    expect(
      mergePluginRoutes([{ path: '', loader, Component: Events }], undefined)
    ).toEqual([{ path: '', loader, Component: Events }]);
    expect(mergePluginRoutes([{ path: '', loader }], undefined)).toEqual([
      { path: '', loader, Component: undefined },
    ]);
  });
});
