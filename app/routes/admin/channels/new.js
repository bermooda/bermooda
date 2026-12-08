// /admin/channels/new: create a sales channel.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  createChannel,
  parseCreateChannelInput,
} from '#/core/channels/index.server.js';

import { routes } from '#/routes.js';
import { AdminChannelEditorPage } from '#/ui/admin/channels-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminChannelEditorPage,
    { mode: 'create', actionData },
    { title: 'New sales channel', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const input = await parseCreateChannelInput({
      name: formData.get('name')?.toString(),
      handle: formData.get('handle')?.toString(),
      domain: formData.get('domain')?.toString(),
      currency: formData.get('currency')?.toString(),
      locale: formData.get('locale')?.toString(),
    });
    await createChannel(input);
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin channel create failed',
          source: 'admin/channels/new',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.channels.index.href(), 302);
}

export default createController(routes.admin.channels.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
