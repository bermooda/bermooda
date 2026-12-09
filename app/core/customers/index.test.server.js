// app/core/customers/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Address, OrderLine } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertCustomer, insertOrder, insertRow } from '#/test/helpers/rows.js';

const {
  buildCustomerSearchWhere,
  countCustomersWithOrders,
  getCustomerAdminDetail,
  pickCustomerProfileFields,
  getCustomer,
  updateCustomer,
  createCustomer,
  listCustomers,
  listAddresses,
  addAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
  listOrders,
  getOrder,
} = await import('#/core/customers/index.server.js');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const ADDRESS = {
  firstName: 'Alice',
  lastName: 'Smith',
  line1: '123 Main St',
  city: 'Springfield',
  state: 'IL',
  postalCode: '62701',
  country: 'US',
};

/**
 * @param {string} customerId
 * @param {Partial<typeof Address.$inferInsert>} [values]
 */
function insertAddress(customerId, values = {}) {
  return insertRow(Address, { ...ADDRESS, customerId, ...values });
}

/** @param {string} customerId */
async function defaults(customerId) {
  const rows = await db.query.address.findMany({
    where: { customerId, isDefault: true },
  });
  return rows.map((row) => row.id);
}

/** @type {{ id: string }} */
let customer;

beforeEach(async () => {
  await resetDatabase();
  customer = await insertCustomer({
    email: 'alice@example.com',
    name: 'Alice',
  });
});

// ---------------------------------------------------------------------------
// buildCustomerSearchWhere
// ---------------------------------------------------------------------------

describe('buildCustomerSearchWhere', () => {
  it('returns empty object when query is blank', () => {
    expect(buildCustomerSearchWhere('')).toEqual({});
    expect(buildCustomerSearchWhere('   ')).toEqual({});
    expect(buildCustomerSearchWhere(undefined)).toEqual({});
  });

  it('builds OR filter on email and name', () => {
    const where = buildCustomerSearchWhere('alice');
    expect(where.OR).toHaveLength(2);
    expect(Object.values(where.OR[0].email)).toEqual(['%alice%']);
    expect(Object.values(where.OR[1].name)).toEqual(['%alice%']);
  });
});

// ---------------------------------------------------------------------------
// pickCustomerProfileFields
// ---------------------------------------------------------------------------

describe('pickCustomerProfileFields', () => {
  it('keeps only allowed profile fields', () => {
    expect(
      pickCustomerProfileFields({
        name: 'Bob',
        phone: '+1555',
        preferredLocale: 'fr',
        email: 'hacker@evil.com',
      })
    ).toEqual({
      name: 'Bob',
      phone: '+1555',
      preferredLocale: 'fr',
    });
  });
});

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

describe('getCustomer', () => {
  it('returns customer with addresses when found', async () => {
    const address = await insertAddress(customer.id);

    const result = await getCustomer(customer.id);

    expect(result?.email).toBe('alice@example.com');
    expect(result?.addresses.map((a) => a.id)).toEqual([address.id]);
  });

  it('returns null when customer is not found', async () => {
    expect(await getCustomer('nonexistent')).toBeNull();
  });
});

describe('getCustomerAdminDetail', () => {
  it('lists default address first and the newest 20 orders', async () => {
    const other = await insertAddress(customer.id);
    const main = await insertAddress(customer.id, { isDefault: true });
    for (let i = 0; i < 21; i += 1) {
      await insertOrder({
        customerId: customer.id,
        createdAt: new Date(Date.UTC(2026, 0, 1 + i)),
      });
    }

    const detail = await getCustomerAdminDetail(customer.id);

    expect(detail?.addresses.map((a) => a.id)).toEqual([main.id, other.id]);
    expect(detail?.orders).toHaveLength(20);
    expect(detail?.orders[0].createdAt.toISOString()).toBe(
      '2026-01-21T00:00:00.000Z'
    );
    expect(await getCustomerAdminDetail('missing')).toBeNull();
  });
});

describe('updateCustomer', () => {
  it('only updates allowed fields (name, phone, preferredLocale)', async () => {
    const updated = await updateCustomer(customer.id, {
      name: 'Bob',
      phone: '+1555',
      preferredLocale: 'fr',
      email: 'hacker@evil.com',
      emailVerified: false,
    });

    expect(updated).toMatchObject({
      name: 'Bob',
      phone: '+1555',
      preferredLocale: 'fr',
      email: 'alice@example.com',
    });
  });

  it('leaves fields that are not given unchanged', async () => {
    const updated = await updateCustomer(customer.id, { phone: '+1999' });

    expect(updated).toMatchObject({ name: 'Alice', phone: '+1999' });
    expect((await updateCustomer(customer.id, {})).phone).toBe('+1999');
  });

  it('fails for unknown customers', async () => {
    await expect(
      updateCustomer('missing', { name: 'X' })
    ).rejects.toMatchObject({ code: 'DB_RECORD_NOT_FOUND' });
  });
});

describe('createCustomer', () => {
  it('creates a customer with a normalized email', async () => {
    const result = await createCustomer({
      email: '  Bob@Example.COM ',
      name: 'Bob',
      phone: '+1555',
    });

    expect(result).toMatchObject({
      email: 'bob@example.com',
      name: 'Bob',
      phone: '+1555',
    });
  });

  it('throws CUSTOMER_EMAIL_EXISTS when email is taken', async () => {
    await expect(
      createCustomer({ email: ' ALICE@example.com' })
    ).rejects.toMatchObject({
      code: 'CUSTOMER_EMAIL_EXISTS',
    });
  });

  it('throws EMAIL_INVALID for a malformed email', async () => {
    await expect(createCustomer({ email: 'alice' })).rejects.toMatchObject({
      code: 'EMAIL_INVALID',
    });
  });
});

describe('listCustomers', () => {
  it('returns paginated customers, newest first, with total count', async () => {
    const bob = await insertCustomer({
      email: 'bob@example.com',
      name: 'Bob',
      createdAt: new Date(Date.now() + 1000),
    });

    const result = await listCustomers({ page: 1, limit: 1 });

    expect(result.total).toBe(2);
    expect(result.customers.map((c) => c.id)).toEqual([bob.id]);
  });

  it('searches email and name and counts orders on request', async () => {
    await insertCustomer({ email: 'bob@example.com', name: 'Bob' });
    await insertOrder({ customerId: customer.id });
    await insertOrder({ customerId: customer.id });

    const result = await listCustomers({ q: 'ALI', includeOrderCount: true });

    expect(result.total).toBe(1);
    expect(result.customers[0]).toMatchObject({
      email: 'alice@example.com',
      _count: { orders: 2 },
    });
    expect((await listCustomers()).customers[0]._count).toBeUndefined();
  });
});

describe('countCustomersWithOrders', () => {
  it('counts matching customers that have ordered', async () => {
    await insertCustomer({ email: 'bob@example.com' });
    const carol = await insertCustomer({ email: 'carol@example.com' });
    await insertOrder({ customerId: customer.id });
    await insertOrder({ customerId: carol.id });

    expect(await countCustomersWithOrders()).toBe(2);
    expect(await countCustomersWithOrders('carol')).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Address book
// ---------------------------------------------------------------------------

describe('listAddresses', () => {
  it('returns all addresses for a customer', async () => {
    await insertAddress(customer.id);
    await insertAddress(customer.id);
    await insertAddress((await insertCustomer()).id);

    expect(await listAddresses(customer.id)).toHaveLength(2);
  });
});

describe('addAddress', () => {
  it('adds an address without touching defaults when isDefault is false', async () => {
    const main = await insertAddress(customer.id, { isDefault: true });

    const added = await addAddress(customer.id, { ...ADDRESS, city: 'Austin' });

    expect(added).toMatchObject({ customerId: customer.id, city: 'Austin' });
    expect(await defaults(customer.id)).toEqual([main.id]);
  });

  it('makes the new address the only default when isDefault=true', async () => {
    await insertAddress(customer.id, { isDefault: true });

    const added = await addAddress(customer.id, {
      ...ADDRESS,
      isDefault: true,
    });

    expect(await defaults(customer.id)).toEqual([added.id]);
  });
});

describe('updateAddress', () => {
  it('unsets other defaults when isDefault=true', async () => {
    await insertAddress(customer.id, { isDefault: true });
    const address = await insertAddress(customer.id);

    await updateAddress(address.id, customer.id, { isDefault: true });

    expect(await defaults(customer.id)).toEqual([address.id]);
  });

  it('updates fields of the customer’s own address only', async () => {
    const address = await insertAddress(customer.id);
    const other = await insertCustomer();

    const updated = await updateAddress(address.id, customer.id, {
      city: 'Chicago',
    });
    expect(updated.city).toBe('Chicago');

    await expect(
      updateAddress(address.id, other.id, { city: 'Nope' })
    ).rejects.toMatchObject({ code: 'DB_RECORD_NOT_FOUND' });
  });
});

describe('deleteAddress', () => {
  it('does nothing when address is not found or not the customer’s', async () => {
    const address = await insertAddress(customer.id);

    await deleteAddress('nonexistent', customer.id);
    await deleteAddress(address.id, (await insertCustomer()).id);

    expect(await listAddresses(customer.id)).toHaveLength(1);
  });

  it('deletes a non-default address without promoting another', async () => {
    const address = await insertAddress(customer.id);
    await insertAddress(customer.id);

    await deleteAddress(address.id, customer.id);

    expect(await listAddresses(customer.id)).toHaveLength(1);
    expect(await defaults(customer.id)).toEqual([]);
  });

  it('promotes the most recently created address when the default is deleted', async () => {
    await insertAddress(customer.id, { createdAt: new Date('2026-01-01') });
    const newest = await insertAddress(customer.id, {
      createdAt: new Date('2026-01-03'),
    });
    const main = await insertAddress(customer.id, {
      isDefault: true,
      createdAt: new Date('2026-01-02'),
    });

    await deleteAddress(main.id, customer.id);

    expect(await defaults(customer.id)).toEqual([newest.id]);
  });

  it('deletes the last address, default or not', async () => {
    const main = await insertAddress(customer.id, { isDefault: true });

    await deleteAddress(main.id, customer.id);

    expect(await listAddresses(customer.id)).toEqual([]);
  });
});

describe('setDefaultAddress', () => {
  it('makes the address the only default', async () => {
    await insertAddress(customer.id, { isDefault: true });
    const address = await insertAddress(customer.id);

    const updated = await setDefaultAddress(address.id, customer.id);

    expect(updated.isDefault).toBe(true);
    expect(await defaults(customer.id)).toEqual([address.id]);
  });
});

// ---------------------------------------------------------------------------
// Order history
// ---------------------------------------------------------------------------

describe('listOrders', () => {
  it('returns the customer’s orders with lines, newest first, and the total', async () => {
    const ids = [];
    for (let day = 1; day <= 3; day += 1) {
      const order = await insertOrder({
        customerId: customer.id,
        createdAt: new Date(`2026-01-0${day}`),
      });
      await insertRow(OrderLine, {
        orderId: order.id,
        title: 'Hat',
        quantity: 1,
        priceCents: 100,
        totalCents: 100,
      });
      ids.push(order.id);
    }
    await insertOrder();

    const first = await listOrders(customer.id);
    const second = await listOrders(customer.id, { page: 2, limit: 2 });

    expect(first.total).toBe(3);
    expect(first.orders.map((o) => o.id)).toEqual([...ids].reverse());
    expect(first.orders[0].lines).toHaveLength(1);
    expect(second.orders.map((o) => o.id)).toEqual([ids[0]]);
  });
});

describe('getOrder', () => {
  it('returns the order with lines, shipments and returns when it belongs to the customer', async () => {
    const order = await insertOrder({ customerId: customer.id });

    const result = await getOrder(order.id, customer.id);

    expect(result).toMatchObject({
      id: order.id,
      lines: [],
      shipments: [],
      returns: [],
    });
  });

  it('returns null when the order does not belong to the customer', async () => {
    const order = await insertOrder({ customerId: customer.id });

    expect(await getOrder(order.id, (await insertCustomer()).id)).toBeNull();
    expect(await getOrder('missing', customer.id)).toBeNull();
  });
});
