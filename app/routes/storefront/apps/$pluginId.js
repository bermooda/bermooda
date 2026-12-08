// /apps/:pluginId/* — a plugin's storefront pages (`storefront/routes` in the
// plugin). Enabled plugins only. GET runs the route's `loader` and renders
// its `Component` with `{ loaderData, params }`; POST runs its `action`: a
// `Response` passes through, data re-renders with `actionData`.

import { createController } from 'remix/router';

import {
  getRegisteredPluginBySlug,
  isPluginEnabled,
} from '#/core/plugins/index.server.js';
import { resolvePluginStorefrontRoute } from '#/core/plugins/routes/index.js';

import { routes } from '#/routes.js';
import { renderPluginPage } from '#/ui/storefront/plugin-page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @returns {Promise<{ pluginId: string, path: string, manifest: object | null, status: string, descriptor?: any }>}
 */
async function resolve(context) {
  const pluginId = context.params.pluginId ?? '';
  const path = context.params.path ?? '';
  const manifest = getRegisteredPluginBySlug(pluginId);
  if (!manifest) return { pluginId, path, manifest: null, status: 'not-found' };
  if (!(await isPluginEnabled(manifest.id))) {
    return { pluginId, path, manifest, status: 'disabled' };
  }
  const descriptor = resolvePluginStorefrontRoute(pluginId, path);
  if (!descriptor) {
    const hasRoutes = resolvePluginStorefrontRoute(pluginId, '') != null;
    return {
      pluginId,
      path,
      manifest,
      status: hasRoutes ? 'no-match' : 'no-storefront-routes',
    };
  }
  return { pluginId, path, manifest, status: 'ok', descriptor };
}

/**
 * The params plugin loaders and actions get: `pluginId`, the rest of the
 * path as `*` (React Router's splat, kept for plugins), and the route's own.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {{ params: Record<string, string> }} descriptor
 */
function pluginParams(context, descriptor) {
  return {
    'pluginId': context.params.pluginId,
    '*': context.params.path ?? '',
    ...descriptor.params,
  };
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: unknown, status?: number }} [submission]
 */
async function render(context, submission = {}) {
  const page = await resolve(context);
  if (page.status !== 'ok' || !page.descriptor.Component) {
    return renderPluginPage(context, {
      ...page,
      status: page.status === 'ok' ? 'no-match' : page.status,
    });
  }
  const { descriptor } = page;
  const params = pluginParams(context, descriptor);
  const loaderData =
    typeof descriptor.loader === 'function'
      ? await descriptor.loader({ request: context.request, params })
      : null;
  if (loaderData instanceof Response) return loaderData;
  return renderPluginPage(
    context,
    {
      ...page,
      Component: descriptor.Component,
      props: { loaderData, actionData: submission.actionData, params },
    },
    { status: submission.status }
  );
}

export default createController(routes.storefront.apps.$pluginId, {
  actions: {
    index: (context) => render(context),

    async action(context) {
      const page = await resolve(context);
      if (page.status === 'not-found' || page.status === 'disabled') {
        return new Response('Not Found', { status: 404 });
      }
      if (typeof page.descriptor?.action !== 'function') {
        return new Response('Method Not Allowed', {
          status: 405,
          headers: { Allow: 'GET, HEAD' },
        });
      }
      const result = await page.descriptor.action({
        request: context.request,
        params: pluginParams(context, page.descriptor),
      });
      if (result instanceof Response) return result;
      return render(context, { actionData: result });
    },
  },
});
