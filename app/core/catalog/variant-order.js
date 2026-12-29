/**
 * The order of a product's variants (a relational-query `orderBy`). The first
 * one gives a listing its price, so variants that share a position need a
 * stable order: oldest first.
 */
export const VARIANT_ORDER = /** @type {const} */ ({
  position: 'asc',
  createdAt: 'asc',
  id: 'asc',
});
