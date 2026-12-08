// /admin/channels: sales channels; set the default channel and per-channel
// variant prices.

import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  loadChannelAdminIndexData,
  parseChannelAdminAction,
  setChannelPriceOverride,
  updateChannel,
} from '#/core/channels/index.server.js';

import { routes } from '#/routes.js';
import { AdminChannelsPage } from '#/ui/admin/channels-page.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [options]
 */
async function render(context, { status } = {}) {
  const data = await loadChannelAdminIndexData({ limit: 100 });
  return renderAdminPage(context, AdminChannelsPage, data, { status });
}

/**
 * @param {FormData} formData
 * @returns {Promise<boolean>} whether it worked
 */
async function runIntent(formData) {
  try {
    const parsed = await parseChannelAdminAction(formData);
    if (parsed.intent === 'set-default') {
      await updateChannel(parsed.channelId, { isDefault: true });
      return true;
    }
    if (parsed.intent === 'set-price') {
      await setChannelPriceOverride(parsed);
      return true;
    }
  } catch (err) {
    // Validation errors carry a `code`; anything else is logged.
    if (!err?.code) {
      handleError(err, {
        message: 'Admin channel action failed',
        source: 'admin/channels',
      });
    }
    return false;
  }
  return false;
}

export default createController(routes.admin.channels, {
  actions: {
    index: (context) => render(context),
    async action(context) {
      const ok = await runIntent(await context.request.formData());
      // The React list showed no error either; it renders unchanged.
      if (!ok) return render(context, { status: 400 });
      return redirectToList(context);
    },
  },
});
