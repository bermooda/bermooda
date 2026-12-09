// app/test/helpers/rows.js
// Insert rows into the test database (`#/test/helpers/db.js`) with the least
// a test has to spell out. Each returns the inserted row.
//
//   const variant = await insertVariant({ sku: 'HAT' }); // and its product
//   const customer = await insertCustomer();
//   const cart = await insertRow(Cart, { token: 't1', customerId: customer.id });

import { randomUUID } from 'node:crypto';

import {
  Customer,
  Location,
  Order,
  Product,
  ProductVariant,
} from '#/libs/db/schema/index.server.js';

import { db } from '#/test/helpers/db.js';

/**
 * @template {import('drizzle-orm').Table} T
 * @param {T} table
 * @param {T['$inferInsert']} values
 * @returns {Promise<T['$inferSelect']>}
 */
export async function insertRow(table, values) {
  const [row] = await db
    .insert(/** @type {any} */ (table))
    .values(values)
    .returning();
  return row;
}

/**
 * @template {import('drizzle-orm').Table} T
 * @param {T} table
 * @param {T['$inferInsert'][]} values
 * @returns {Promise<T['$inferSelect'][]>}
 */
export async function insertRows(table, values) {
  return db.insert(/** @type {any} */ (table)).values(values).returning();
}

/** @param {Partial<typeof Customer.$inferInsert>} [values] */
export function insertCustomer(values = {}) {
  return insertRow(Customer, {
    email: `${randomUUID()}@example.com`,
    ...values,
  });
}

/** @param {Partial<typeof Product.$inferInsert>} [values] */
export function insertProduct(values = {}) {
  return insertRow(Product, values);
}

/**
 * A variant, and a product for it unless `productId` is given.
 *
 * @param {Partial<typeof ProductVariant.$inferInsert>} [values]
 */
export async function insertVariant(values = {}) {
  const productId = values.productId ?? (await insertProduct()).id;
  return insertRow(ProductVariant, { ...values, productId });
}

/** @param {Partial<typeof Location.$inferInsert>} [values] */
export function insertLocation(values = {}) {
  return insertRow(Location, {
    name: 'Warehouse',
    code: randomUUID(),
    ...values,
  });
}

/** @param {Partial<typeof Order.$inferInsert>} [values] */
export function insertOrder(values = {}) {
  return insertRow(Order, {
    orderNumber: randomUUID(),
    email: 'buyer@example.com',
    currency: 'USD',
    subtotalCents: 1000,
    totalCents: 1000,
    shippingAddressJson: '{}',
    ...values,
  });
}
