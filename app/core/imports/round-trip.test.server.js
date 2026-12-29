// app/core/imports/round-trip.test.server.js
// The exports go back in through the imports unchanged.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  buildCsv,
  exportCustomersCsv,
  exportProductsCsv,
} from '#/core/exports/index.server.js';
import {
  importCustomersCsv,
  importProductsCsv,
  PRODUCT_IMPORT_HEADERS,
} from '#/core/imports/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertCustomer } from '#/test/helpers/rows.js';

describe('export and import round trip', () => {
  beforeEach(resetDatabase);

  it('keeps product titles, SKUs and negative stock', async () => {
    const title = '=Lamp, "tall"\nand narrow';
    await importProductsCsv(
      buildCsv(PRODUCT_IMPORT_HEADERS, [
        ['', '', title, '-SKU', -2, true, 'USD:1999'],
      ])
    );
    const exported = await exportProductsCsv();

    const result = await importProductsCsv(exported.csv);

    expect(result).toEqual({ created: 0, updated: 1, errors: [] });
    expect(exported.csv).toContain("'=Lamp");
    expect(await exportProductsCsv()).toEqual(exported);
    const [variant] = await db.query.productVariant.findMany();
    expect(variant.sku).toBe('-SKU');
    expect(variant.inventoryCount).toBe(-2);
    const [translation] = await db.query.translation.findMany({
      where: { field: 'title' },
    });
    expect(translation.value).toBe(title);
  });

  it('keeps customer names and phone numbers', async () => {
    const values = { name: '@Ann\nLee', phone: '+1 (555) 123-4567' };
    const customer = await insertCustomer(values);
    const { csv } = await exportCustomersCsv();

    const result = await importCustomersCsv(csv);

    expect(result).toEqual({ created: 0, updated: 1, errors: [] });
    const after = await db.query.customer.findFirst({
      where: { id: customer.id },
    });
    expect({ name: after?.name, phone: after?.phone }).toEqual(values);
  });
});
