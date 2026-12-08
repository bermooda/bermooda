// /admin/price-lists/:id: a price list's entries; add or update an entry.

import { createController } from 'remix/router';

import { loadProductTitleMap } from '#/core/catalog/translations.server.js';
import { listRecentVariantsForInventory } from '#/core/inventory/index.server.js';
import {
  getPriceList,
  upsertPriceListEntry,
} from '#/core/pricing/index.server.js';

import { routes } from '#/routes.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';
import { AdminPriceListPage } from '#/ui/admin/price-lists-page.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, message?: string, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const [priceList, recentVariants] = await Promise.all([
    getPriceList(context.params.id),
    listRecentVariantsForInventory({ take: 50 }),
  ]);
  if (!priceList) return renderStatusPage(context, 404);

  const productIds = recentVariants
    .map((variant) => variant.productId ?? variant.product?.id)
    .filter(Boolean);
  const titleMap = await loadProductTitleMap(productIds);
  const variants = recentVariants.map((variant) => {
    const productId = variant.productId ?? variant.product?.id;
    return {
      id: variant.id,
      sku: variant.sku,
      title: productId ? (titleMap.get(productId) ?? null) : null,
    };
  });

  return renderAdminPage(
    context,
    AdminPriceListPage,
    { priceList, variants, actionData },
    { title: `${priceList.name} — Price lists`, status }
  );
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 */
async function runIntent(context, formData) {
  if (formData.get('intent') !== 'add-entry') {
    return { error: 'Unknown action.' };
  }
  const variantId = formData.get('variantId')?.toString();
  const priceCents = parseInt(
    formData.get('priceCents')?.toString() ?? '0',
    10
  );
  const minQuantity = parseInt(
    formData.get('minQuantity')?.toString() ?? '1',
    10
  );
  if (!variantId || priceCents <= 0) {
    return { error: 'Invalid price list entry.' };
  }

  try {
    await upsertPriceListEntry({
      priceListId: context.params.id,
      variantId,
      priceCents,
      minQuantity,
    });
    return { ok: true, message: 'Entry saved.' };
  } catch (err) {
    return { error: err.message ?? 'Could not save entry.' };
  }
}

export default createController(routes.admin.priceLists.$id, {
  actions: {
    show: (context) => render(context),
    async action(context) {
      const result = await runIntent(context, await context.request.formData());
      return render(context, {
        actionData: result,
        status: result.error ? 400 : 200,
      });
    },
  },
});
