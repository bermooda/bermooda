// app/core/catalog/types/index.server.js
// Bundle expansion helpers for inventory.

import db from '#/libs/db/index.server.js';

async function getBundleComponents(productId, client) {
  return client.query.bundleItem.findMany({
    where: { bundleProductId: productId },
    with: { componentVariant: true },
    orderBy: { createdAt: 'asc' },
  });
}

/**
 * Expand bundle lines into component variant quantities for inventory.
 * @param {Array<{ variantId: string, quantity: number }>} items
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} [client]
 * @returns {Promise<Array<{ variantId: string, quantity: number }>>}
 */
export async function expandBundleInventoryItems(items, client = db) {
  const expanded = [];

  for (const item of items) {
    const variant = await client.query.productVariant.findFirst({
      where: { id: item.variantId },
      with: { product: { columns: { productType: true } } },
    });
    if (!variant) continue;

    if (variant.product.productType !== 'bundle') {
      expanded.push(item);
      continue;
    }

    const components = await getBundleComponents(variant.productId, client);
    for (const component of components) {
      expanded.push({
        variantId: component.componentVariantId,
        quantity: item.quantity * component.quantity,
      });
    }
  }

  return expanded;
}
