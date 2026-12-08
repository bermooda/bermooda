// GET /api/admin/v1/wishlist-items/:id — get wishlist item
// DELETE /api/admin/v1/wishlist-items/:id — delete wishlist item
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import { createDomainErrorMapper } from '#/libs/api/admin/index.server.js';
import {
  deleteWishlistItem,
  getWishlistItem,
} from '#/core/wishlists/index.server.js';

import { routes } from '#/routes.js';

const mapWishlistError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
});

async function show({ params }) {
  try {
    const item = await getWishlistItem(params.id);
    return Response.json({ item });
  } catch (err) {
    return mapWishlistError(err);
  }
}

async function destroy({ params }) {
  try {
    await deleteWishlistItem(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    return mapWishlistError(err);
  }
}

export default createController(routes.api.admin.v1.wishlistItems.$id, {
  actions: {
    show,
    destroy,
  },
});
