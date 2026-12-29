// app/core/imports/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { InventoryLevel, VariantPrice } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertLocation,
  insertProduct,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule('#/core/catalog/index.server.js', {
  createProduct: fn(),
  updateProduct: fn(),
});

await mockModule('#/core/customers/index.server.js', {
  createCustomer: fn(),
  updateCustomer: fn(),
});

const { createProduct, updateProduct } =
  await import('#/core/catalog/index.server.js');
const { createCustomer, updateCustomer } =
  await import('#/core/customers/index.server.js');
const { decrementInventory } = await import('#/core/inventory/index.server.js');
const {
  importCustomersCsv,
  importProductsCsv,
  parseImportInput,
  parseImportPricesField,
  resolveImportTemplate,
  runImport,
  serializeImportResult,
  validateImportType,
} = await import('#/core/imports/index.server.js');

describe('imports', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    createProduct.mockImplementation(() => insertProduct());
  });

  /** @param {string} variantId */
  async function prices(variantId) {
    const rows = await db.query.variantPrice.findMany({
      where: { variantId },
      orderBy: { currency: 'asc' },
    });
    return rows.map(({ currency, priceCents }) => ({ currency, priceCents }));
  }

  it('validateImportType accepts known types', () => {
    expect(() => validateImportType('products')).not.toThrow();
    expect(() => validateImportType('customers')).not.toThrow();
    expect(() => validateImportType('orders')).toThrow(/Invalid import type/);
  });

  it('parseImportInput validates required fields', () => {
    expect(() =>
      parseImportInput({ type: 'products', csv: 'title\nSample' })
    ).not.toThrow();

    expect(() => parseImportInput({ type: 'products' })).toThrow(/required/i);
  });

  it('parseImportPricesField parses currency pairs', () => {
    expect(parseImportPricesField('USD:1999;eur:1500')).toEqual([
      { currency: 'USD', priceCents: 1999 },
      { currency: 'EUR', priceCents: 1500 },
    ]);
    expect(parseImportPricesField('')).toEqual([]);
  });

  it('resolveImportTemplate returns downloadable CSV', () => {
    const template = resolveImportTemplate('products');
    expect(template.filename).toBe('product-import-template.csv');
    expect(template.csv).toContain('variant_id');
    expect(template.csv).toContain('Sample Product');
  });

  it('serializeImportResult normalizes error rows', () => {
    expect(
      serializeImportResult({
        created: 1,
        updated: 2,
        errors: [{ row: ['bad'], error: 'Missing title' }],
      })
    ).toEqual({
      created: 1,
      updated: 2,
      errors: [{ row: ['bad'], error: 'Missing title' }],
    });
  });

  it('importProductsCsv creates a product when no ids match', async () => {
    const csv = [
      'variant_id,product_id,title,sku,inventory_count,inventory_tracked,prices',
      ',,New Product,SKU-1,5,true,USD:2500',
    ].join('\n');

    const result = await importProductsCsv(csv);

    expect(result).toEqual({ created: 1, updated: 0, errors: [] });
    expect(createProduct).toHaveBeenCalledWith({
      title: 'New Product',
      productType: 'physical',
      locale: 'en',
    });
    const [variant] = await db.query.productVariant.findMany();
    expect(variant).toMatchObject({
      sku: 'SKU-1',
      inventoryCount: 5,
      inventoryTracked: true,
    });
    expect(await prices(variant.id)).toEqual([
      { currency: 'USD', priceCents: 2500 },
    ]);
  });

  it('importProductsCsv updates an existing variant by variant_id', async () => {
    const variant = await insertVariant({ sku: 'OLD', inventoryCount: 1 });
    await insertRow(VariantPrice, {
      variantId: variant.id,
      currency: 'USD',
      priceCents: 1000,
    });

    const csv = [
      'variant_id,product_id,title,sku,inventory_count,inventory_tracked,prices',
      `${variant.id},${variant.productId},Updated Product,SKU-2,8,false,USD:3000;EUR:2800`,
    ].join('\n');

    const result = await importProductsCsv(csv);

    expect(result).toEqual({ created: 0, updated: 1, errors: [] });
    expect(updateProduct).toHaveBeenCalledWith(variant.productId, {
      title: 'Updated Product',
      locale: 'en',
    });
    expect(createProduct).not.toHaveBeenCalled();
    expect(
      await db.query.productVariant.findFirst({ where: { id: variant.id } })
    ).toMatchObject({
      sku: 'SKU-2',
      inventoryCount: 8,
      inventoryTracked: false,
    });
    expect(await prices(variant.id)).toEqual([
      { currency: 'EUR', priceCents: 2800 },
      { currency: 'USD', priceCents: 3000 },
    ]);
  });

  it('importProductsCsv updates the first variant of a product by product_id', async () => {
    const product = await insertProduct();
    const first = await insertVariant({ productId: product.id, position: 0 });
    await insertVariant({ productId: product.id, position: 1 });

    const csv = [
      'variant_id,product_id,title,sku,inventory_count,inventory_tracked,prices',
      `,${product.id},Same Product,FIRST,3,true,`,
    ].join('\n');

    expect(await importProductsCsv(csv)).toEqual({
      created: 0,
      updated: 1,
      errors: [],
    });
    expect(
      (await db.query.productVariant.findFirst({ where: { id: first.id } }))
        ?.sku
    ).toBe('FIRST');
  });

  describe('importProductsCsv stock', () => {
    const headers = 'variant_id,title,inventory_count';

    /** @param {string} variantId */
    async function stock(variantId) {
      const variant = await db.query.productVariant.findFirst({
        where: { id: variantId },
        with: { inventoryLevels: { with: { location: true } } },
      });
      return {
        total: variant.inventoryCount,
        levels: Object.fromEntries(
          variant.inventoryLevels.map((level) => [
            level.location.code,
            level.quantity,
          ])
        ),
      };
    }

    async function insertStocked() {
      const main = await insertLocation({ code: 'main', isDefault: true });
      const store = await insertLocation({ code: 'store' });
      const variant = await insertVariant({
        inventoryTracked: true,
        inventoryCount: 8,
      });
      for (const [location, quantity] of [
        [main, 5],
        [store, 3],
      ]) {
        await insertRow(InventoryLevel, {
          variantId: variant.id,
          locationId: location.id,
          quantity,
        });
      }
      return variant;
    }

    it('survives the next stock change', async () => {
      const variant = await insertStocked();

      await importProductsCsv(`${headers}\n${variant.id},Lamp,20`);
      await decrementInventory([{ variantId: variant.id, quantity: 1 }]);

      expect(await stock(variant.id)).toEqual({
        total: 19,
        levels: { main: 16, store: 3 },
      });
    });

    it('is the total of all locations, as in the export', async () => {
      const variant = await insertStocked();

      await importProductsCsv(`${headers}\n${variant.id},Lamp,8`);

      expect(await stock(variant.id)).toEqual({
        total: 8,
        levels: { main: 5, store: 3 },
      });
    });

    it('refuses less than the other locations hold, and changes nothing', async () => {
      const variant = await insertStocked();

      const result = await importProductsCsv(
        `${headers}\n${variant.id},Lamp,2`
      );

      expect(result.updated).toBe(0);
      expect(result.errors[0].error).toBe(
        'Other locations hold 3 of this variant'
      );
      expect(updateProduct).not.toHaveBeenCalled();
      expect((await stock(variant.id)).total).toBe(8);
    });

    it('stays as it is when the count is empty', async () => {
      const variant = await insertStocked();

      const result = await importProductsCsv(`${headers}\n${variant.id},Lamp,`);

      expect(result.updated).toBe(1);
      expect((await stock(variant.id)).total).toBe(8);
    });

    it('reports a count that is not a whole number', async () => {
      for (const count of ['many', '1.5', '1e3']) {
        const result = await importProductsCsv(`${headers}\n,Lamp,${count}`);

        expect(result.created).toBe(0);
        expect(result.errors[0].error).toBe('Invalid inventory_count');
      }
      expect(createProduct).not.toHaveBeenCalled();
    });
  });

  it('importCustomersCsv creates a new customer', async () => {
    createCustomer.mockResolvedValue({ id: 'cust-1' });

    const csv = [
      'id,email,name,phone,preferred_locale,created_at',
      ',new@example.com,Jane Doe,+15551234,en,',
    ].join('\n');

    const result = await importCustomersCsv(csv);

    expect(result).toEqual({ created: 1, updated: 0, errors: [] });
    expect(createCustomer).toHaveBeenCalledWith({
      email: 'new@example.com',
      name: 'Jane Doe',
      phone: '+15551234',
      preferredLocale: 'en',
    });
  });

  it('importCustomersCsv reports malformed emails without writing', async () => {
    const csv = [
      'id,email,name,phone,preferred_locale,created_at',
      ',not-an-email,Jane Doe,,en,',
    ].join('\n');

    const result = await importCustomersCsv(csv);

    expect(result.created).toBe(0);
    expectEqual(result.errors, [
      match.objectContaining({ error: 'Invalid email' }),
    ]);
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('importCustomersCsv updates an existing customer by id or email', async () => {
    const byEmail = await insertCustomer({ email: 'existing@example.com' });
    const byId = await insertCustomer();
    updateCustomer.mockResolvedValue({});

    const csv = [
      'id,email,name,phone,preferred_locale,created_at',
      ',existing@example.com,Updated Name,,de,',
      `${byId.id},other@example.com,By Id,,,`,
    ].join('\n');

    const result = await importCustomersCsv(csv);

    expect(result).toEqual({ created: 0, updated: 2, errors: [] });
    expect(updateCustomer).toHaveBeenCalledWith(byEmail.id, {
      name: 'Updated Name',
      phone: null,
      preferredLocale: 'de',
    });
    expect(updateCustomer.mock.calls[1].arguments[0]).toBe(byId.id);
  });

  it('importCustomersCsv leaves an erased customer erased', async () => {
    const erased = await insertCustomer({ erasedAt: new Date() });
    const csv = [
      'id,email,name,phone,preferred_locale,created_at',
      `${erased.id},before@example.com,Jane Doe,+15551234,en,`,
    ].join('\n');

    const result = await importCustomersCsv(csv);

    expectEqual(result.errors, [
      match.objectContaining({ error: 'Customer was erased' }),
    ]);
    expect(updateCustomer).not.toHaveBeenCalled();
    expect(createCustomer).not.toHaveBeenCalled();
  });

  it('runImport dispatches by type', async () => {
    const csv = [
      'variant_id,product_id,title,sku,inventory_count,inventory_tracked,prices',
      ',,Another Product,,0,true,',
    ].join('\n');

    const result = await runImport('products', csv);
    expect(result.created).toBe(1);
  });
});
