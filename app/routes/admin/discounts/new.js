// /admin/discounts/new: create a discount.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import { DB_UNIQUE_VIOLATION } from '#/libs/db/errors/index.server.js';
import {
  createDiscount,
  parseDiscountFormData,
} from '#/core/discounts/index.server.js';

import { routes } from '#/routes.js';
import { AdminDiscountEditorPage } from '#/ui/admin/discounts-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
function render(context, { actionData, status } = {}) {
  return renderAdminPage(
    context,
    AdminDiscountEditorPage,
    { mode: 'create', actionData },
    { title: 'New discount', status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });
  const parsed = parseDiscountFormData(formData, { active: true });
  if (parsed.error) return fail(parsed.error);

  try {
    const discount = await createDiscount(parsed.data);
    return redirect(
      routes.admin.discounts.$id.show.href({ id: discount.id }),
      302
    );
  } catch (err) {
    const { error } = handleAdminActionError(err, {
      source: 'admin.discounts.new',
      shape: 'error',
      knownCodes: {
        [DB_UNIQUE_VIOLATION]: {
          error: 'A discount with that code already exists.',
        },
      },
      userMessage: 'Could not create discount.',
    });
    return fail(error);
  }
}

export default createController(routes.admin.discounts.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
