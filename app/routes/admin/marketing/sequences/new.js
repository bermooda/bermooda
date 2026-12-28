// /admin/marketing/sequences/new: add an abandoned-cart sequence step.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { adminFormErrorMessage } from '#/libs/api/admin-ui/index.server.js';
import {
  createAbandonedCartSequence,
  parseCreateAbandonedCartSequenceInput,
} from '#/core/marketing/index.server.js';

import { routes } from '#/routes.js';
import { AdminMarketingSequencePage } from '#/ui/admin/marketing-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminMarketingSequencePage,
    { actionData },
    { heading: (t) => t('admin.marketing.sequencesNew.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  try {
    await createAbandonedCartSequence(
      parseCreateAbandonedCartSequenceInput({
        name: formData.get('name'),
        stepNumber: formData.get('stepNumber'),
        delayMinutes: formData.get('delayMinutes'),
        subject: formData.get('subject'),
      })
    );
  } catch (err) {
    const error = adminFormErrorMessage(err, {
      message: 'Could not create sequence step.',
      source: 'admin/marketing/sequences/new',
    });
    return render(context, { actionData: { error }, status: 400 });
  }
  return redirect(routes.admin.marketing.index.href(), 302);
}

export default createController(routes.admin.marketing.sequences.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
