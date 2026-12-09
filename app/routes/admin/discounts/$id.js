// /admin/discounts/:id: edit or delete a discount.

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleAdminActionError } from '#/libs/api/admin-ui/index.server.js';
import { DB_UNIQUE_VIOLATION } from '#/libs/db/errors/index.server.js';
import {
  deleteDiscount,
  getDiscount,
  parseDiscountFormData,
  updateDiscount,
} from '#/core/discounts/index.server.js';

import { routes } from '#/routes.js';
import { AdminDiscountEditorPage } from '#/ui/admin/discounts-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const discount = await getDiscount(context.params.id);
  if (!discount) return renderStatusPage(context, 404);

  return renderAdminPage(
    context,
    AdminDiscountEditorPage,
    { mode: 'edit', discount, actionData },
    { title: `${discount.code} — Discounts`, status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const { id } = context.params;
  const formData = await context.request.formData();
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });

  if (formData.get('intent')?.toString() === 'delete') {
    try {
      await deleteDiscount(id);
    } catch (err) {
      const { error } = handleAdminActionError(err, {
        source: 'admin.discounts.edit.delete',
        shape: 'error',
        userMessage: 'Could not delete discount.',
      });
      return fail(error);
    }
    return redirect(routes.admin.discounts.index.href(), 302);
  }

  const active = formData.get('active') === 'true';
  const parsed = parseDiscountFormData(formData, { active });
  if (parsed.error) return fail(parsed.error);

  try {
    await updateDiscount(id, parsed.data);
  } catch (err) {
    const { error } = handleAdminActionError(err, {
      source: 'admin.discounts.edit',
      shape: 'error',
      knownCodes: {
        [DB_UNIQUE_VIOLATION]: {
          error: 'A discount with that code already exists.',
        },
      },
      userMessage: 'Could not save discount.',
    });
    return fail(error);
  }
  return render(context, { actionData: { ok: true } });
}

export default createController(routes.admin.discounts.$id, {
  actions: {
    show: (context) => render(context),
    action,
  },
});
