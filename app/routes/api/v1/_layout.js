// /api/v1/* — the storefront REST API (no API key required for catalog).
// `controllers` pairs each route map node with its handler module; app/router.js
// maps them behind `middleware`.

import { rateLimitMiddleware } from '#/libs/rate-limit.server';

import { routes } from '#/routes';
import addressesValidate from '#/routes/api/v1/addresses/validate';
import cart from '#/routes/api/v1/cart';
import cartToken from '#/routes/api/v1/cart/$token';
import cartTokenLines from '#/routes/api/v1/cart/$token/lines';
import cartTokenLinesLineId from '#/routes/api/v1/cart/$token/lines/$lineId';
import catalog from '#/routes/api/v1/catalog';
import catalogId from '#/routes/api/v1/catalog/$id';
import categories from '#/routes/api/v1/categories';
import checkout from '#/routes/api/v1/checkout';
import checkoutId from '#/routes/api/v1/checkout/$id';
import checkoutIdUpdate from '#/routes/api/v1/checkout/$id/update';
import productsProductIdReviews from '#/routes/api/v1/products/$productId/reviews';
import search from '#/routes/api/v1/search';

/** @type {import('remix/router').Middleware[]} */
export const middleware = [rateLimitMiddleware('api-public')];

export const controllers = [
  [routes.api.v1.catalog, catalog],
  [routes.api.v1.catalog.$id, catalogId],
  [routes.api.v1.products.$productId.reviews, productsProductIdReviews],
  [routes.api.v1.categories, categories],
  [routes.api.v1.search, search],
  [routes.api.v1.cart, cart],
  [routes.api.v1.cart.$token, cartToken],
  [routes.api.v1.cart.$token.lines, cartTokenLines],
  [routes.api.v1.cart.$token.lines.$lineId, cartTokenLinesLineId],
  [routes.api.v1.checkout, checkout],
  [routes.api.v1.checkout.$id, checkoutId],
  [routes.api.v1.checkout.$id.update, checkoutIdUpdate],
  [routes.api.v1.addresses.validate, addressesValidate],
];
