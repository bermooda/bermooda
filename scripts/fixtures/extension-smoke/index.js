// CI fixture theme (see "Extension smoke build" in .github/workflows/ci.yml
// and scripts/check-extension-smoke-build.mjs).
// - `p-limit` is extension-only and itself imports `yocto-queue`; neither is a
//   shop-root dependency, so the server needs this folder's nested install.
// - `clsx@1` is pinned; the theme must get its own copy, not another one in
//   the shop's node_modules.
import clsx from 'clsx';
import pLimit from 'p-limit';

import { defineTheme } from '#/core/themes/define';

const limit = pLimit(1);

function SmokePage() {
  return clsx('extension-smoke', `concurrency-${limit.concurrency}`);
}

export default defineTheme({
  components: {
    Layout: SmokePage,
    HomePage: SmokePage,
    ProductPage: SmokePage,
    CategoryPage: SmokePage,
    CartPage: SmokePage,
    CheckoutLayout: SmokePage,
    NotFoundPage: SmokePage,
  },
});
