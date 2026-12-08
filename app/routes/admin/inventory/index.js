// /admin/inventory: stock per variant and location, and saving one level
// (`intent` = `update-level`, `variantId`, `locationId`, `quantity`).

import { createController } from 'remix/router';

import {
  ensureDefaultLocation,
  listInventoryLevelsForVariants,
  listLocations,
  listRecentVariantsForInventory,
  setInventoryLevelQuantity,
} from '#/core/inventory/index.server.js';

import { routes } from '#/routes.js';
import { AdminInventoryPage } from '#/ui/admin/inventory-page.jsx';
import { redirectToList } from '#/ui/admin/list.server.js';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {number} [status]
 */
async function render(context, status) {
  await ensureDefaultLocation();
  const variants = await listRecentVariantsForInventory();
  const [locations, levelsByVariant] = await Promise.all([
    listLocations(),
    listInventoryLevelsForVariants(variants.map((variant) => variant.id)),
  ]);

  return renderAdminPage(
    context,
    AdminInventoryPage,
    { locations, variants, levelsByVariant },
    { status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  if (formData.get('intent') !== 'update-level') return render(context, 400);

  const variantId = formData.get('variantId')?.toString();
  const locationId = formData.get('locationId')?.toString();
  const quantity = parseInt(formData.get('quantity')?.toString() ?? '0', 10);
  // React showed no message for an invalid update either.
  if (!variantId || !locationId || Number.isNaN(quantity) || quantity < 0) {
    return render(context, 400);
  }

  await setInventoryLevelQuantity(variantId, locationId, quantity);
  return redirectToList(context);
}

export default createController(routes.admin.inventory, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
