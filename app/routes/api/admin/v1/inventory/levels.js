// PUT /api/admin/v1/inventory/levels — set quantity for a variant at a location
// Requires admin-scoped API key (or inventory:write).

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import { requireAdminApiScope } from '#/core/api-keys/middleware.server';
import { setInventoryLevelQuantity } from '#/core/inventory/index.server';

import { routes } from '#/routes';

const mapInventoryError = createDomainErrorMapper({
  badRequest: ['INVENTORY_INVALID'],
  notFound: ['NOT_FOUND'],
});

async function replace({ request }) {
  const methodError = requireMethod(request, 'PUT');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;

  const variantId = String(parsed.body.variantId ?? '').trim();
  const locationId = String(parsed.body.locationId ?? '').trim();
  const quantityRaw = parsed.body.quantity;
  const quantity = Number(quantityRaw);

  if (!variantId || !locationId || !Number.isFinite(quantity) || quantity < 0) {
    return Response.json(
      {
        error: 'variantId, locationId, and non-negative quantity are required',
        code: 'INVENTORY_INVALID',
      },
      { status: 400 }
    );
  }

  try {
    const level = await setInventoryLevelQuantity(
      variantId,
      locationId,
      Math.floor(quantity)
    );
    return Response.json({ level });
  } catch (err) {
    return mapInventoryError(err);
  }
}

export default createController(routes.api.admin.v1.inventory.levels, {
  actions: {
    replace: {
      middleware: [requireAdminApiScope('inventory:write')],
      handler: replace,
    },
  },
});
