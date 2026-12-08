// /admin/plugins/:pluginId/* — a plugin's admin pages (`admin/routes` in the
// plugin). Registered plugins, enabled or not (they stay reachable for
// configuration). GET runs the route's `loader` and renders its `Component`
// with `{ loaderData, actionData, params }`; POST saves the plugin's
// settings (`intent` = `save-settings`) or runs the route's `action`: a
// `Response` passes through, data re-renders the page with `actionData`.

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import { renderPluginHtml } from '#/core/plugins/html.server.js';
import {
  getRegisteredPluginBySlug,
  loadPluginSettings,
  savePluginSettings,
} from '#/core/plugins/index.server.js';
import { resolvePluginAdminRoute } from '#/core/plugins/routes/index.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPluginPage } from '#/ui/admin/plugin-page.jsx';

/**
 * The params plugin loaders, actions and components get: `pluginId`, the
 * rest of the path as `*` (React Router's splat, kept for plugins), and the
 * route's own.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {{ params?: Record<string, string> } | null} descriptor
 */
function pluginParams(context, descriptor) {
  return {
    'pluginId': context.params.pluginId,
    '*': context.params.path ?? '',
    ...descriptor?.params,
  };
}

/**
 * @param {import('remix/router').RequestContext} context
 */
function resolve(context) {
  const pluginId = context.params.pluginId ?? '';
  const splatPath = context.params.path ?? '';
  const manifest = getRegisteredPluginBySlug(pluginId);
  if (!manifest) return { status: 'not-found', pluginId, splatPath };

  const rootDescriptor = resolvePluginAdminRoute(pluginId, '');
  const descriptor = resolvePluginAdminRoute(pluginId, splatPath);
  // Settings-only plugins (settings schema, no admin routes) have a page on
  // the root path.
  const settingsPage = Boolean(manifest.settings?.length) && splatPath === '';

  if (!rootDescriptor && !descriptor && !settingsPage) {
    return { status: 'no-admin-routes', pluginId, splatPath, manifest };
  }
  if (!descriptor && !settingsPage) {
    return { status: 'no-match', pluginId, splatPath, manifest };
  }
  return { status: 'ok', pluginId, splatPath, manifest, descriptor };
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: any, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const page = resolve(context);
  const meta = {
    title: `Plugin: ${page.pluginId} — Admin`,
    description: `Admin UI for plugin ${page.pluginId}`,
  };
  if (page.status !== 'ok') {
    return renderAdminPage(context, AdminPluginPage, page, {
      ...meta,
      status,
    });
  }

  const { descriptor, manifest } = page;
  const params = pluginParams(context, descriptor);
  const loaderData =
    typeof descriptor?.loader === 'function'
      ? await descriptor.loader({ request: context.request, params })
      : null;
  if (loaderData instanceof Response) return loaderData;

  const Component = descriptor?.Component ?? null;
  const props = { loaderData, actionData, params };
  // A component that throws or renders nothing is left out (logged), so
  // one plugin cannot break the page, as with admin slot blocks.
  const renders =
    Component != null &&
    (await renderPluginHtml(Component, props, manifest.id)) !== '';
  const pluginSettings =
    manifest.settings?.length && page.splatPath === ''
      ? await loadPluginSettings(manifest)
      : {};

  return renderAdminPage(
    context,
    AdminPluginPage,
    {
      ...page,
      descriptor: undefined,
      Component: renders ? Component : null,
      hasPage: Component != null,
      props,
      pluginSettings,
      actionData,
    },
    { ...meta, status }
  );
}

/**
 * The core `save-settings` intent of the settings form.
 *
 * @param {object} manifest
 * @param {FormData} formData
 * @returns {Promise<{ intent: 'save-settings', error?: string, success?: true, savedSettings?: string }>}
 */
async function saveSettings(manifest, formData) {
  const intent = 'save-settings';
  const pluginId = formData.get('pluginId');
  if (!pluginId || pluginId !== manifest.id) {
    return { intent, error: 'Missing pluginId' };
  }
  if (!manifest.settings?.length) {
    return { intent, error: 'No settings for plugin' };
  }
  try {
    await savePluginSettings(manifest.id, manifest, formData);
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin plugin settings save failed',
          source: 'admin/plugins/$pluginId',
        }).data.error;
    return { intent, error };
  }
  return { intent, success: true, savedSettings: manifest.id };
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const page = resolve(context);
  if (page.status === 'not-found') {
    return render(context, { status: 404 });
  }

  const contentType = context.request.headers.get('content-type') ?? '';
  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    // A clone: the plugin's action reads the body itself.
    const formData = await context.request.clone().formData();
    if (formData.get('intent') === 'save-settings') {
      const result = await saveSettings(page.manifest, formData);
      return render(context, {
        actionData: result,
        status: result.error ? 400 : undefined,
      });
    }
  }

  const descriptor = page.status === 'ok' ? page.descriptor : null;
  if (typeof descriptor?.action !== 'function') {
    return new Response('Method Not Allowed', {
      status: 405,
      headers: { Allow: 'GET, HEAD' },
    });
  }
  const result = await descriptor.action({
    request: context.request,
    params: pluginParams(context, descriptor),
  });
  if (result instanceof Response) return result;
  return render(context, { actionData: result });
}

export default createController(routes.admin.plugins.$pluginId, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
