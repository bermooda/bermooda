// /admin/loyalty: the loyalty program settings (`intent` =
// `save-settings`); the page comes back with "Settings saved".

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  getLoyaltyConfig,
  parseLoyaltySettingsInput,
  updateLoyaltySettings,
} from '#/core/loyalty/index.server.js';

import { routes } from '#/routes.js';
import { AdminLoyaltyPage } from '#/ui/admin/loyalty-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok: boolean }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const config = await getLoyaltyConfig();
  return renderAdminPage(
    context,
    AdminLoyaltyPage,
    { config, actionData },
    { status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  if (formData.get('intent') !== 'save-settings') {
    return render(context, { actionData: { ok: false }, status: 400 });
  }
  try {
    await updateLoyaltySettings(
      parseLoyaltySettingsInput({
        enabled: formData.get('enabled'),
        pointsPerDollar: formData.get('pointsPerDollar'),
        redemptionRateCents: formData.get('redemptionRateCents'),
        referralBonusPoints: formData.get('referralBonusPoints'),
      })
    );
  } catch (err) {
    // React showed no message for a failed save; unexpected errors are
    // logged.
    if (!err?.code) {
      handleError(err, {
        message: 'Admin loyalty settings save failed',
        source: 'admin/loyalty',
      });
    }
    return render(context, { actionData: { ok: false }, status: 400 });
  }
  return render(context, { actionData: { ok: true } });
}

export default createController(routes.admin.loyalty, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
