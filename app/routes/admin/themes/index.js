// /admin/themes: the registered themes, activating one (`intent` =
// `activate`) and saving the active theme's settings (`save-settings`).

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import { get } from '#/core/settings/index.server.js';
import {
  getRegisteredTheme,
  listRegisteredThemes,
  listSkippedThemes,
  loadThemeSettings,
  resolveActiveTheme,
  saveThemeSettings,
  setActiveTheme,
} from '#/core/themes/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminThemesPage } from '#/ui/admin/themes-page.jsx';

const META = {
  title: 'Themes — Admin',
  description: 'Manage storefront themes',
};

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string, savedSettings?: boolean, activated?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const [activeThemeRaw, activeTheme] = await Promise.all([
    get('activeTheme'),
    resolveActiveTheme(),
  ]);
  return renderAdminPage(
    context,
    AdminThemesPage,
    {
      themes: listRegisteredThemes(),
      skippedThemes: listSkippedThemes(),
      activeThemeId: typeof activeThemeRaw === 'string' ? activeThemeRaw : null,
      activeTheme,
      themeSettings: await loadThemeSettings(activeTheme),
      actionData,
    },
    { ...META, status }
  );
}

/**
 * @param {FormData} formData
 * @returns {Promise<{ error?: string, savedSettings?: boolean, activated?: string }>}
 */
async function runIntent(formData) {
  const intent = formData.get('intent');
  const themeId = formData.get('themeId')?.toString();

  if (intent === 'activate') {
    if (!themeId) return { error: 'Missing themeId' };
    await setActiveTheme(themeId);
    return { activated: themeId };
  }

  if (intent === 'save-settings') {
    if (!themeId) return { error: 'Missing themeId' };
    const manifest = getRegisteredTheme(themeId);
    if (!manifest) return { error: 'Theme not found' };
    await saveThemeSettings(themeId, manifest, formData);
    return { savedSettings: true };
  }

  return { error: `Unknown intent: ${intent}` };
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  let result;
  try {
    result = await runIntent(formData);
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin theme update failed',
          source: 'admin/themes',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return render(context, {
    actionData: result,
    status: result.error ? 400 : undefined,
  });
}

export default createController(routes.admin.themes, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
