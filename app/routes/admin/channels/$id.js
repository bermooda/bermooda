// /admin/channels/:id: edit a sales channel.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  getChannel,
  parseUpdateChannelInput,
  updateChannel,
} from '#/core/channels/index.server.js';

import { routes } from '#/routes.js';
import { AdminChannelEditorPage } from '#/ui/admin/channels-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  let channel;
  try {
    channel = await getChannel(context.params.id);
  } catch (err) {
    if (err?.code === 'CHANNEL_NOT_FOUND')
      return renderStatusPage(context, 404);
    throw err;
  }
  return renderAdminPage(
    context,
    AdminChannelEditorPage,
    { mode: 'edit', channel, actionData },
    { title: `${channel.name ?? 'Edit channel'} — Channels`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    const input = await parseUpdateChannelInput({
      name: formData.get('name')?.toString(),
      handle: formData.get('handle')?.toString(),
      domain: formData.get('domain')?.toString(),
      currency: formData.get('currency')?.toString(),
      locale: formData.get('locale')?.toString(),
      active: formData.get('active'),
    });
    await updateChannel(context.params.id, input);
  } catch (err) {
    // Validation errors (`code`) explain themselves; others are logged.
    const error = err?.code
      ? err.message
      : handleError(err, {
          message: 'Admin channel save failed',
          source: 'admin/channels/:id',
        }).data.error;
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.channels.index.href(), 302);
}

export default createController(routes.admin.channels.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
