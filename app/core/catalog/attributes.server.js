// app/core/catalog/attributes.server.js
// Product attribute CRUD for faceted search metadata.

import { eq } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  ProductAttribute,
  ProductAttributeValue,
} from '#/libs/db/schema/index.server.js';

export async function listProductAttributes(productId) {
  return db.query.productAttribute.findMany({
    where: { productId },
    orderBy: { position: 'asc' },
    with: { values: { orderBy: { position: 'asc' } } },
  });
}

export async function createProductAttribute(productId, { name, values = [] }) {
  return db.transaction(async (tx) => {
    const [attribute] = await tx
      .insert(ProductAttribute)
      .values({ productId, name })
      .returning();
    const rows = values.length
      ? await tx
          .insert(ProductAttributeValue)
          .values(
            values.map((value, index) => ({
              attributeId: attribute.id,
              value,
              position: index,
            }))
          )
          .returning()
      : [];
    return { ...attribute, values: rows };
  });
}

export async function deleteProductAttribute(attributeId) {
  return oneRow(
    await db
      .delete(ProductAttribute)
      .where(eq(ProductAttribute.id, attributeId))
      .returning()
  );
}
