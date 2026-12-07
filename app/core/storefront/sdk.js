// app/core/storefront/sdk.js
// The theme SDK: everything a storefront theme (`bermooda.contract` 2)
// imports from bermooda on the server. Themes import `#/core/storefront/sdk`
// and nothing else from `#/core` or `#/routes`, so the app can move its
// internals without breaking them (docs/themes.md).
//
// Islands (`public/` folders) cannot import this module: the asset server
// serves only `public/` folders. They import the UI kit and icons from
// `#/ui/public/*` and get everything else as props.

import config from '#/libs/config';

// URLs: `routes.storefront.products.$slug.show.href({ slug })`
export { routes } from '#/routes';

// Per-request values (React: useT, useLocale, useFormatPrice, useColorMode)
export {
  getColorMode,
  getFormatPrice,
  getLocale,
  getT,
} from '#/ui/app-context';

// Storefront layout data (React: useRouteLoaderData('routes/storefront/_layout'))
export { getStorefront } from '#/ui/storefront/context';

// Plugin slot blocks, rendered on the server
export { SlotBlocks } from '#/ui/storefront/slot-blocks';

// Class names
export { cx } from '#/ui/public/cx';

// Display helpers (pure; also safe to call before rendering)
export { formatPrice } from '#/core/currency/format';
export { cartLineTotal, summarizeCartLines } from '#/core/cart/lines';
export {
  findVariantBySelectedOptions,
  isVariantInStock,
  pickVariantPriceForCurrency,
  resolveProductDisplayPrice,
  resolveProductHref,
  resolveProductSlug,
} from '#/core/catalog/display';
export { STOREFRONT_CATALOG_PAGE_SIZE } from '#/core/catalog/filter-params';
export { LOCALE_LABELS } from '#/core/i18n/locales';
export { parseShippingAddressSnapshot } from '#/core/orders/address-snapshot';
export { resolveCatalogMediaUrl } from '#/core/storage/media';

/**
 * The account home customers land on after signing in
 * (`config.auth.customerCallbackUrl`).
 */
export const customerAccountHome = config.auth.customerCallbackUrl;
