// app/core/customers/index.server.js
// Customer service: profile, address book, and order history.
// Auth is handled by better-auth (app/libs/auth/customer/index.server.js).
// This service is data-only — no auth imports.

import { and, eq, ne } from 'drizzle-orm';

import { isValidEmail, normalizeEmail } from '#/utils/email.js';
import { countWhere } from '#/libs/db/count/index.server.js';
import { oneRow } from '#/libs/db/errors/index.server.js';
import { containsFilter } from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import { Address, Customer, Order } from '#/libs/db/schema/index.server.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CUSTOMER_PROFILE_FIELDS = ['name', 'phone', 'preferredLocale'];

const CUSTOMER_ORDER_LIST_WITH = /** @type {const} */ ({ lines: true });

const CUSTOMER_ORDER_DETAIL_WITH = /** @type {const} */ ({
  lines: true,
  shipments: { with: { lines: true } },
  returns: { with: { lines: true } },
});

// ---------------------------------------------------------------------------
// Address helpers
// ---------------------------------------------------------------------------

/**
 * Unset default flags on a customer's addresses, optionally keeping one id.
 *
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} tx
 * @param {string} customerId
 * @param {string} [exceptAddressId]
 */
async function clearDefaultAddresses(tx, customerId, exceptAddressId) {
  await tx
    .update(Address)
    .set({ isDefault: false })
    .where(
      and(
        eq(Address.customerId, customerId),
        eq(Address.isDefault, true),
        exceptAddressId ? ne(Address.id, exceptAddressId) : undefined
      )
    );
}

/**
 * Update a customer's address, or fail with `DB_RECORD_NOT_FOUND`.
 *
 * @param {import('#/libs/db/client.server.js').DatabaseOrTransaction} client
 * @param {string} addressId
 * @param {string} customerId
 * @param {object} data
 */
async function updateCustomerAddress(client, addressId, customerId, data) {
  return oneRow(
    await client
      .update(Address)
      .set(data)
      .where(and(eq(Address.id, addressId), eq(Address.customerId, customerId)))
      .returning(),
    'Address not found'
  );
}

/**
 * Build a relational-query where clause for customer list search.
 *
 * @param {string} [q]
 * @returns {object}
 */
export function buildCustomerSearchWhere(q) {
  const query = q?.trim();
  if (!query) return {};

  return {
    OR: [{ email: containsFilter(query) }, { name: containsFilter(query) }],
  };
}

/**
 * Pick allowed customer profile fields from an update payload.
 *
 * @param {object} data
 * @returns {object}
 */
export function pickCustomerProfileFields(data) {
  const allowed = {};
  for (const field of CUSTOMER_PROFILE_FIELDS) {
    if (data[field] !== undefined) {
      allowed[field] = data[field];
    }
  }
  return allowed;
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

/**
 * Get a customer by id, including their addresses.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getCustomer(id) {
  const customer = await db.query.customer.findFirst({
    where: { id },
    with: { addresses: true },
  });
  return customer ?? null;
}

/**
 * Load admin customer detail with addresses and recent orders.
 *
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getCustomerAdminDetail(id) {
  const customer = await db.query.customer.findFirst({
    where: { id },
    columns: {
      id: true,
      email: true,
      name: true,
      phone: true,
      preferredLocale: true,
      createdAt: true,
    },
    with: {
      addresses: { orderBy: { isDefault: 'desc', createdAt: 'asc' } },
      orders: {
        orderBy: { createdAt: 'desc' },
        limit: 20,
        columns: {
          id: true,
          orderNumber: true,
          status: true,
          currency: true,
          totalCents: true,
          createdAt: true,
        },
      },
    },
  });
  return customer ?? null;
}

/**
 * Update allowed profile fields for a customer.
 * Only name, phone, and preferredLocale may be updated.
 * @param {string} id
 * @param {{ name?: string, phone?: string, preferredLocale?: string }} data
 * @returns {Promise<object>}
 */
export async function updateCustomer(id, data) {
  const fields = pickCustomerProfileFields(data);
  if (Object.keys(fields).length === 0) {
    const customer = await db.query.customer.findFirst({ where: { id } });
    if (!customer) return oneRow([], 'Customer not found');
    return customer;
  }
  return oneRow(
    await db
      .update(Customer)
      .set(fields)
      .where(eq(Customer.id, id))
      .returning(),
    'Customer not found'
  );
}

/**
 * Create a customer profile. The email is trimmed and lowercased so it matches
 * lookups from imports and auth.
 *
 * @param {{ email: string, name?: string|null, phone?: string|null, preferredLocale?: string|null }} data
 * @returns {Promise<object>}
 */
export async function createCustomer({
  email: rawEmail,
  name = null,
  phone = null,
  preferredLocale = null,
}) {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    throw Object.assign(new Error('Enter a valid email address.'), {
      code: 'EMAIL_INVALID',
    });
  }

  const existing = await db.query.customer.findFirst({ where: { email } });
  if (existing) {
    throw Object.assign(
      new Error('A customer with that email already exists.'),
      { code: 'CUSTOMER_EMAIL_EXISTS' }
    );
  }

  const [customer] = await db
    .insert(Customer)
    .values({
      email,
      name,
      phone,
      ...(preferredLocale ? { preferredLocale } : {}),
    })
    .returning();
  return customer;
}

/**
 * List customers with optional search and pagination.
 *
 * @param {{ page?: number, limit?: number, q?: string }} options
 * @returns {Promise<{ customers: object[], total: number }>}
 */
export async function listCustomers({
  page = 1,
  limit = 20,
  q,
  includeOrderCount = false,
} = {}) {
  const where = buildCustomerSearchWhere(q);
  const [rows, total] = await Promise.all([
    db.query.customer.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * limit,
      limit,
      columns: {
        id: true,
        email: true,
        name: true,
        phone: true,
        preferredLocale: true,
        emailVerified: true,
        createdAt: true,
        updatedAt: true,
      },
      ...(includeOrderCount
        ? {
            extras: {
              orderCount: (customer) =>
                db.$count(Order, eq(Order.customerId, customer.id)),
            },
          }
        : {}),
    }),
    countWhere('customer', where),
  ]);

  const customers = includeOrderCount
    ? rows.map(({ orderCount, ...customer }) => ({
        ...customer,
        _count: { orders: Number(orderCount) },
      }))
    : rows;

  return { customers, total };
}

/**
 * Count customers matching search that have at least one order.
 *
 * @param {string} [q]
 * @returns {Promise<number>}
 */
export async function countCustomersWithOrders(q) {
  const where = buildCustomerSearchWhere(q);
  return countWhere('customer', { ...where, orders: true });
}

// ---------------------------------------------------------------------------
// Address book
// ---------------------------------------------------------------------------

/**
 * List all addresses for a customer.
 * @param {string} customerId
 * @returns {Promise<object[]>}
 */
export async function listAddresses(customerId) {
  return db.query.address.findMany({ where: { customerId } });
}

/**
 * Add an address for a customer.
 * If isDefault=true, unsets any existing default first (in a transaction).
 * @param {string} customerId
 * @param {object} data
 * @returns {Promise<object>}
 */
export async function addAddress(customerId, data) {
  if (data.isDefault) {
    return db.transaction(async (tx) => {
      await clearDefaultAddresses(tx, customerId);
      const [address] = await tx
        .insert(Address)
        .values({ ...data, customerId })
        .returning();
      return address;
    });
  }

  const [address] = await db
    .insert(Address)
    .values({ ...data, customerId })
    .returning();
  return address;
}

/**
 * Update an address.
 * If isDefault=true, unsets existing defaults for the same customer first (in a transaction).
 * @param {string} addressId
 * @param {string} customerId
 * @param {object} data
 * @returns {Promise<object>}
 */
export async function updateAddress(addressId, customerId, data) {
  if (data.isDefault) {
    return db.transaction(async (tx) => {
      await clearDefaultAddresses(tx, customerId, addressId);
      return updateCustomerAddress(tx, addressId, customerId, data);
    });
  }

  return updateCustomerAddress(db, addressId, customerId, data);
}

/**
 * Delete an address.
 * If the deleted address was default, promotes the most recently created
 * remaining address as default.
 * @param {string} addressId
 * @param {string} customerId
 * @returns {Promise<void>}
 */
export async function deleteAddress(addressId, customerId) {
  const address = await db.query.address.findFirst({
    where: { id: addressId, customerId },
  });

  if (!address) return;

  await db.delete(Address).where(eq(Address.id, addressId));

  if (address.isDefault) {
    const next = await db.query.address.findFirst({
      where: { customerId },
      orderBy: { createdAt: 'desc', id: 'desc' },
    });

    if (next) {
      await db
        .update(Address)
        .set({ isDefault: true })
        .where(eq(Address.id, next.id));
    }
  }
}

/**
 * Set an address as default, unsetting all other defaults for the same customer.
 * @param {string} addressId
 * @param {string} customerId
 * @returns {Promise<object>}
 */
export async function setDefaultAddress(addressId, customerId) {
  return db.transaction(async (tx) => {
    await clearDefaultAddresses(tx, customerId, addressId);
    return updateCustomerAddress(tx, addressId, customerId, {
      isDefault: true,
    });
  });
}

// ---------------------------------------------------------------------------
// Order history
// ---------------------------------------------------------------------------

/**
 * List orders for a customer with their lines, newest first.
 * @param {string} customerId
 * @param {{ page?: number, limit?: number }} options
 * @returns {Promise<{ orders: object[], total: number }>}
 */
export async function listOrders(customerId, { page = 1, limit = 20 } = {}) {
  const [orders, total] = await Promise.all([
    db.query.order.findMany({
      where: { customerId },
      with: CUSTOMER_ORDER_LIST_WITH,
      orderBy: { createdAt: 'desc' },
      offset: (page - 1) * limit,
      limit,
    }),
    db.$count(Order, eq(Order.customerId, customerId)),
  ]);

  return { orders, total };
}

/**
 * Get a full order with its lines.
 * Returns null if the order does not belong to the given customerId.
 * @param {string} orderId
 * @param {string} customerId
 * @returns {Promise<object|null>}
 */
export async function getOrder(orderId, customerId) {
  const order = await db.query.order.findFirst({
    where: { id: orderId, customerId },
    with: CUSTOMER_ORDER_DETAIL_WITH,
  });
  return order ?? null;
}
