// /admin/settings: the shop settings in sections (general, SEO, currencies,
// locales, tax, shipping, address validation, admin users, email
// templates). Each section's form posts an `intent`; the page comes back on
// that section with `{ ok, intent, error? }`.

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server';
import { handleError } from '#/libs/error/index.server';
import { listProvidersWithDetails as listAddressValidationProviders } from '#/core/address-validation/index.server';
import { getAdminRequestLocale } from '#/core/i18n/index.server';
import { ADMIN_AVAILABLE_LOCALES } from '#/core/i18n/locales';
import {
  listAdminUsers,
  requirePermission,
  SETTINGS_MANAGE_PERMISSION,
  updateAdminUserRole,
} from '#/core/rbac/index.server';
import { parseSeoSettingsFormData } from '#/core/seo/input';
import {
  getAdminSettingsSnapshot,
  saveAddressValidationSettings,
  saveCurrencySettings,
  saveGeneralSettings,
  saveLocaleSettings,
  saveSeoSettings,
  saveShippingSettings,
  saveTaxSettings,
  set,
} from '#/core/settings/index.server';
import { parseUploadFileInput, uploadMedia } from '#/core/storage/index.server';

import { routes } from '#/routes';
import { renderAdminPage } from '#/ui/admin/page.server';
import { AdminSettingsPage } from '#/ui/admin/settings-page';

/** The section each intent's form is in. */
const SECTION_BY_INTENT = {
  'save-general': 'general',
  'save-seo': 'seo',
  'upload-seo-image': 'seo',
  'remove-seo-image': 'seo',
  'save-currencies': 'currencies',
  'save-locales': 'locales',
  'save-tax': 'tax',
  'save-shipping': 'shipping',
  'save-address-validation': 'address-validation',
  'change-role': 'admin-users',
};

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{
 *   actionData?: { ok: boolean, intent?: string, error?: string },
 *   status?: number,
 * }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const [settings, users, adminLocale] = await Promise.all([
    getAdminSettingsSnapshot(),
    listAdminUsers(),
    getAdminRequestLocale(context.request),
  ]);
  return renderAdminPage(
    context,
    AdminSettingsPage,
    {
      data: {
        ...settings,
        adminLocale,
        adminAvailableLocales: ADMIN_AVAILABLE_LOCALES,
        users,
        addressValidationProviders: listAddressValidationProviders(),
      },
      active: SECTION_BY_INTENT[actionData?.intent ?? ''] ?? 'general',
      returnTo: `${context.url.pathname}${context.url.search}`,
      actionData,
    },
    { status }
  );
}

/**
 * Runs one section's `intent`.
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string} intent
 * @param {FormData} formData
 * @returns {Promise<boolean>} false for an unknown intent
 */
async function runIntent(context, intent, formData) {
  switch (intent) {
    case 'save-general':
      await saveGeneralSettings({
        shopName: formData.get('shopName'),
        contactEmail: formData.get('contactEmail'),
      });
      return true;
    case 'save-seo':
      await saveSeoSettings(parseSeoSettingsFormData(formData));
      return true;
    case 'upload-seo-image': {
      const file = parseUploadFileInput(formData.get('file'));
      const { url } = await uploadMedia(file);
      await set('seo.ogImageUrl', url);
      return true;
    }
    case 'remove-seo-image':
      await set('seo.ogImageUrl', '');
      return true;
    case 'save-currencies':
      await saveCurrencySettings({
        currencies: formData.getAll('currencies').map(String),
        defaultCurrency: formData.get('defaultCurrency'),
      });
      return true;
    case 'save-locales':
      await saveLocaleSettings({
        locales: formData.getAll('locales').map(String),
        defaultLocale: formData.get('defaultLocale'),
      });
      return true;
    case 'save-tax':
      await saveTaxSettings({
        taxMode: formData.get('taxMode'),
        taxRegions: formData.get('taxRegions'),
      });
      return true;
    case 'save-shipping':
      await saveShippingSettings({
        shippingZones: formData.get('shippingZones'),
      });
      return true;
    case 'save-address-validation':
      await saveAddressValidationSettings({
        provider: formData.get('provider'),
      });
      return true;
    case 'change-role':
      await requirePermission(
        context.get(adminAuthContext),
        SETTINGS_MANAGE_PERMISSION
      );
      await updateAdminUserRole(
        formData.get('userId')?.toString(),
        formData.get('role')?.toString()
      );
      return true;
    default:
      return false;
  }
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const intent = formData.get('intent')?.toString() ?? '';
  try {
    if (!(await runIntent(context, intent, formData))) {
      return render(context, {
        actionData: { ok: false, error: 'Unknown intent.' },
        status: 400,
      });
    }
  } catch (err) {
    // Known errors (`code`) explain themselves; others are logged.
    const error =
      err?.code === 'FORBIDDEN'
        ? 'Forbidden'
        : err?.code
          ? err.message
          : handleError(err, {
              message: 'Admin settings save failed',
              source: 'admin/settings',
            }).data.error;
    return render(context, {
      actionData: { ok: false, intent, error },
      status: 400,
    });
  }
  return render(context, { actionData: { ok: true, intent } });
}

export default createController(routes.admin.settings, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
