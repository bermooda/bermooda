// /admin/plugins: the registered plugins, enabling or disabling one
// (`intent` = `enable` / `disable`, `pluginId`) and the block order of their
// storefront slots (`reorder`, `order` = JSON ids).

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  listRegisteredPlugins,
  resolvePluginAdminRoute,
  setPluginEnabledState,
  setPluginOrder,
  sortPluginsByOrder,
} from '#/core/plugins/index.server.js';
import { get } from '#/core/settings/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPluginsPage } from '#/ui/admin/plugins-page.jsx';

const META = {
  title: 'Plugins — Admin',
  description: 'Manage storefront plugins',
};

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ active?: string, status?: number }} [options]
 */
async function render(context, { active = 'plugins', status } = {}) {
  const allPlugins = listRegisteredPlugins();
  const [enabledPlugins, pluginOrderRaw] = await Promise.all([
    get('enabledPlugins'),
    get('pluginOrder'),
  ]);
  const pluginOrder = Array.isArray(pluginOrderRaw) ? pluginOrderRaw : [];
  const plugins = [...allPlugins]
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((manifest) => ({
      ...manifest,
      hasAdminUi: Boolean(resolvePluginAdminRoute(manifest.slug, '')),
    }));

  return renderAdminPage(
    context,
    AdminPluginsPage,
    {
      plugins,
      orderedPlugins: sortPluginsByOrder(allPlugins, pluginOrder),
      enabledPlugins: Array.isArray(enabledPlugins) ? enabledPlugins : [],
      active,
    },
    { ...META, status }
  );
}

/**
 * @param {FormData} formData
 * @returns {Promise<string | null>} an error message, or null when done
 */
async function runIntent(formData) {
  const intent = formData.get('intent');

  if (intent === 'enable' || intent === 'disable') {
    const pluginId = formData.get('pluginId')?.toString();
    if (!pluginId) return 'Missing pluginId';
    await setPluginEnabledState(pluginId, intent === 'enable');
    return null;
  }

  if (intent === 'reorder') {
    const orderRaw = formData.get('order')?.toString();
    if (!orderRaw) return 'Missing order';
    let orderedIds;
    try {
      orderedIds = JSON.parse(orderRaw);
    } catch {
      return 'Invalid order';
    }
    if (!Array.isArray(orderedIds)) return 'Invalid order';
    await setPluginOrder(orderedIds);
    return null;
  }

  return `Unknown intent: ${intent}`;
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const active =
    formData.get('intent') === 'reorder' ? 'block-order' : 'plugins';
  let error;
  try {
    error = await runIntent(formData);
  } catch (err) {
    // React showed no message; the page comes back with the saved state.
    handleError(err, {
      message: 'Admin plugin update failed',
      source: 'admin/plugins',
    });
    error = 'failed';
  }
  return render(context, { active, status: error ? 400 : undefined });
}

export default createController(routes.admin.plugins, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
