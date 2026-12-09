// app/core/catalog/relations.server.js
// Related, cross-sell, and upsell product links.

import { and, eq } from 'drizzle-orm';

import db from '#/libs/db/index.server.js';
import { ProductRelation } from '#/libs/db/schema/index.server.js';

export const RELATION_TYPES = ['related', 'cross_sell', 'upsell'];

export async function listProductRelations(productId, relationType) {
  return db.query.productRelation.findMany({
    where: {
      productId,
      ...(relationType ? { relationType } : {}),
    },
    orderBy: { position: 'asc' },
    with: {
      related: {
        with: {
          variants: { with: { prices: true }, limit: 1 },
        },
      },
    },
  });
}

export async function setProductRelations(
  productId,
  relationType,
  relatedProductIds
) {
  if (!RELATION_TYPES.includes(relationType)) {
    throw new Error('INVALID_RELATION_TYPE');
  }

  await db
    .delete(ProductRelation)
    .where(
      and(
        eq(ProductRelation.productId, productId),
        eq(ProductRelation.relationType, relationType)
      )
    );

  if (!relatedProductIds?.length) return;

  await db.insert(ProductRelation).values(
    relatedProductIds.map((relatedId, index) => ({
      productId,
      relatedId,
      relationType,
      position: index,
    }))
  );
}
