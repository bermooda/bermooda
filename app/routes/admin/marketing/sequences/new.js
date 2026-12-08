// /admin/marketing/sequences/new: add an abandoned-cart sequence step.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import {
  createAbandonedCartSequence,
  parseCreateAbandonedCartSequenceInput,
} from '#/core/marketing/index.server';

import { routes } from '#/routes';
import { AdminMarketingSequencePage } from '#/ui/admin/marketing-page';
import { renderAdminPage } from '#/ui/admin/page.server';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminMarketingSequencePage,
    { actionData },
    { status }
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
    if (err.code === 'SEQUENCE_INVALID') {
      return render(context, {
        actionData: { error: err.message },
        status: 400,
      });
    }
    throw err;
  }
  return redirect(routes.admin.marketing.index.href(), 302);
}

export default createController(routes.admin.marketing.sequences.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
