// /admin/pos: point-of-sale sessions of the signed-in staff member (open,
// close, draft orders).

import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import {
  closePosSession,
  createPosDraftOrder,
  loadPosAdminIndexData,
  openPosSession,
  parseCloseSessionFromForm,
  parseCreateDraftOrderFromForm,
  parseOpenSessionFromForm,
} from '#/core/pos/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPosPage } from '#/ui/admin/pos-page.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ status?: number }} [submission]
 */
async function render(context, { status } = {}) {
  const user = context.get(adminAuthContext);
  const data = await loadPosAdminIndexData({ staffId: user.id });
  return renderAdminPage(context, AdminPosPage, data, { status });
}

/**
 * Each intent: runs it with the form data and the staff member's id.
 *
 * @type {Record<string, (formData: FormData, staffId: string) => Promise<unknown>>}
 */
const INTENTS = {
  'open-session': (formData, staffId) =>
    openPosSession(parseOpenSessionFromForm(formData, { staffId })),
  'close-session': (formData) =>
    closePosSession(parseCloseSessionFromForm(formData)),
  'create-draft': (formData) =>
    createPosDraftOrder(parseCreateDraftOrderFromForm(formData)),
};

/**
 * The page shows no result (as in React): a refused action answers `400`.
 *
 * @param {import('remix/router').RequestContext} context
 */
async function action(context) {
  const formData = await context.request.formData();
  const run = INTENTS[formData.get('intent')?.toString() ?? ''];
  if (!run) return render(context, { status: 400 });

  try {
    await run(formData, context.get(adminAuthContext).id);
  } catch (err) {
    // No message on the page (as in React), but an unexpected error is
    // logged and alerted.
    adminFormErrorMessage(err, {
      message: 'Point-of-sale action failed.',
      source: 'admin.pos',
    });
    return render(context, { status: 400 });
  }
  return render(context);
}

export default createController(routes.admin.pos, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
