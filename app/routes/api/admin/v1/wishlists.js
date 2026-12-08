// GET /api/admin/v1/wishlists — list customer wishlist items
// POST /api/admin/v1/wishlists — add or remove wishlist item
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import { getCustomer } from '#/core/customers/index.server.js';
import {
  addToWishlist,
  listWishlistItems,
  parseWishlistListParams,
  parseWishlistMutationFromJson,
  removeFromWishlist,
} from '#/core/wishlists/index.server.js';

import { routes } from '#/routes.js';

const mapWishlistError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: [
    'CUSTOMER_ID_REQUIRED',
    'VARIANT_ID_REQUIRED',
    'INVALID_WISHLIST_ACTION',
  ],
});

async function index({ request }) {
  const url = new URL(request.url);

  try {
    const params = parseWishlistListParams(url.searchParams);
    const customer = await getCustomer(params.customerId);
    if (!customer) {
      return Response.json(
        { error: 'Customer not found', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    const result = await listWishlistItems(params);
    return Response.json(result);
  } catch (err) {
    return mapWishlistError(err);
  }
}

async function action({ request }) {
  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) {
    return Response.json(
      { error: 'Invalid JSON', code: 'INVALID_JSON' },
      { status: 400 }
    );
  }

  try {
    const { customerId, variantId, intent } = parseWishlistMutationFromJson(
      parsed.body
    );
    const customer = await getCustomer(customerId);
    if (!customer) {
      return Response.json(
        { error: 'Customer not found', code: 'NOT_FOUND' },
        { status: 404 }
      );
    }

    if (intent === 'remove') {
      await removeFromWishlist(customerId, variantId);
    } else {
      await addToWishlist(customerId, variantId, { validateCustomer: false });
    }

    const result = await listWishlistItems({ customerId });
    return Response.json(result);
  } catch (err) {
    return mapWishlistError(err);
  }
}

export default createController(routes.api.admin.v1.wishlists, {
  actions: {
    index,
    action,
  },
});
