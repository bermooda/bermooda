// app/core/gdpr/erase.server.js
// Erase a customer: delete or anonymise what the shop stores about them and
// keep what orders, refunds and ledgers need to add up. The test
// (erase.test.server.js) lists every table with customer data and what happens
// to it; docs/customer-data.md is the merchants' version.

import { eq, inArray, or } from 'drizzle-orm';

import { normalizeEmail } from '#/utils/email.js';
import { containsCondition } from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  AbandonedCartSend,
  Address,
  AuditLog,
  BackInStockSubscription,
  CampaignDelivery,
  Cart,
  CheckoutSession,
  CompanyMember,
  Customer,
  CustomerAccount,
  CustomerGroupMember,
  CustomerSession,
  CustomerTwoFactor,
  CustomerVerification,
  ExportRun,
  GiftCard,
  Order,
  Quote,
  Refund,
  Return,
  Review,
  StoreCreditLedger,
  WebhookDelivery,
  WebhookEvent,
  Wishlist,
} from '#/libs/db/schema/index.server.js';
import { buildCsv, parseCsv } from '#/core/exports/csv.server.js';
import {
  emailIs,
  emailPattern,
  ownedByOrGuest,
} from '#/core/gdpr/match.server.js';

const ANONYMIZED_EMAIL_DOMAIN = 'anonymized.invalid';
const ERASED_TEXT = '[erased]';

/** Search terms per query; each is a `LIKE` over the payloads of a table. */
const TERMS_PER_QUERY = 50;

/** Keys whose value is personal in an audit entry or event about a customer. */
const PERSONAL_KEYS = new Set([
  'email',
  'name',
  'firstName',
  'lastName',
  'company',
  'phone',
  'image',
  'line1',
  'line2',
  'city',
  'state',
  'postalCode',
  'reason',
  'note',
  'notes',
  'ipAddress',
  'userAgent',
]);

/**
 * An order's address without the person: only the country stays, for tax
 * records.
 *
 * @param {string|null} json
 * @returns {string|null}
 */
function anonymizeAddressJson(json) {
  if (!json) return json;
  let country;
  try {
    country = JSON.parse(json)?.country;
  } catch {
    // An address that cannot be read is replaced as a whole.
  }
  return JSON.stringify({
    firstName: 'Anonymized',
    lastName: 'Customer',
    company: null,
    line1: 'Redacted',
    line2: null,
    city: 'Redacted',
    state: null,
    postalCode: null,
    country: country ?? 'XX',
    phone: null,
    email: null,
  });
}

/**
 * @param {string|null} json
 * @returns {unknown} the parsed value, or the text itself when it is not JSON
 */
function parseStored(json) {
  try {
    return JSON.parse(json ?? 'null');
  } catch {
    return json;
  }
}

/**
 * Whether a string anywhere in `value` passes `test`.
 *
 * @param {unknown} value
 * @param {(text: string) => boolean} test
 * @returns {boolean}
 */
function someString(value, test) {
  if (typeof value === 'string') return test(value);
  if (!value || typeof value !== 'object') return false;
  return Object.values(value).some((entry) => someString(entry, test));
}

/**
 * `value` without personal fields and without the email in other text.
 *
 * @param {unknown} value
 * @param {RegExp} email
 * @returns {unknown}
 */
function redact(value, email) {
  if (typeof value === 'string') return value.replace(email, ERASED_TEXT);
  if (Array.isArray(value)) return value.map((entry) => redact(entry, email));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      PERSONAL_KEYS.has(key) && entry !== null
        ? ERASED_TEXT
        : redact(entry, email),
    ])
  );
}

/**
 * @param {string|null} json
 * @param {RegExp} email
 */
function redactJson(json, email) {
  return json === null
    ? null
    : JSON.stringify(redact(parseStored(json), email));
}

/**
 * Load the rows of `table` where one of `columns` contains one of `terms`. A
 * first pass: `%` and `_` in a term match more, so callers check each row.
 *
 * @param {any} table
 * @param {string[]} columns
 * @param {string[]} terms
 * @returns {Promise<Array<Record<string, any>>>}
 */
async function findRowsContaining(table, columns, terms) {
  const found = new Map();
  for (let start = 0; start < terms.length; start += TERMS_PER_QUERY) {
    const chunk = terms.slice(start, start + TERMS_PER_QUERY);
    const rows = await db
      .select()
      .from(table)
      .where(
        or(
          ...columns.flatMap((column) =>
            chunk.map((term) =>
              containsCondition(table[column], term.replaceAll('\\', '_'))
            )
          )
        )
      );
    for (const row of rows) found.set(row.id, row);
  }
  return [...found.values()];
}

/**
 * The stored payloads that name the customer, with what to replace them by.
 * They are read before the transaction, as this scans whole tables.
 *
 * @param {{ customerId: string, email: string, anonymizedEmail: string, orders: Array<{ id: string, orderNumber: string, paymentIntentId: string|null }> }} person
 * @returns {Promise<Array<{ table: any, id: string, set: Record<string, unknown> }>>}
 */
async function planPayloadUpdates({
  customerId,
  email,
  anonymizedEmail,
  orders,
}) {
  const updates = [];
  const pattern = emailPattern(email);
  const isAboutCustomer = (/** @type {string} */ text) =>
    text.includes(customerId) || text.search(pattern) !== -1;
  const personTerms = [customerId, email];

  const auditEntries = await findRowsContaining(
    AuditLog,
    ['entityId', 'diffJson', 'metadataJson'],
    personTerms
  );
  for (const entry of auditEntries) {
    const about =
      entry.entityId === customerId ||
      [entry.diffJson, entry.metadataJson].some((json) =>
        someString(parseStored(json), isAboutCustomer)
      );
    if (!about) continue;
    updates.push({
      table: AuditLog,
      id: entry.id,
      set: {
        diffJson: redactJson(entry.diffJson, pattern),
        metadataJson: redactJson(entry.metadataJson, pattern),
      },
    });
  }

  const deliveries = await findRowsContaining(
    WebhookDelivery,
    ['payload', 'responseBody'],
    personTerms
  );
  for (const delivery of deliveries) {
    const about = [delivery.payload, delivery.responseBody].some((json) =>
      someString(parseStored(json), isAboutCustomer)
    );
    if (!about) continue;
    updates.push({
      table: WebhookDelivery,
      id: delivery.id,
      set: {
        payload: redactJson(delivery.payload, pattern),
        responseBody: null,
      },
    });
  }

  // Payment providers send billing details. Their events name the order or
  // the payment; the event id, which stops it from being handled twice, stays.
  const paymentRefs = new Set(
    orders.flatMap(({ id, paymentIntentId }) =>
      paymentIntentId ? [id, paymentIntentId] : [id]
    )
  );
  const paymentEvents = await findRowsContaining(
    WebhookEvent,
    ['payload'],
    [...personTerms, ...paymentRefs]
  );
  for (const event of paymentEvents) {
    const about = someString(
      parseStored(event.payload),
      (text) => paymentRefs.has(text) || isAboutCustomer(text)
    );
    if (!about) continue;
    updates.push({ table: WebhookEvent, id: event.id, set: { payload: '{}' } });
  }

  const orderNumbers = new Set(orders.map((order) => order.orderNumber));
  const exportRuns = await db.query.exportRun.findMany({
    where: { exportType: { in: ['orders', 'customers'] } },
    columns: { id: true },
  });
  for (const { id } of exportRuns) {
    // One file at a time: each may hold every order of the shop.
    const run = await db.query.exportRun.findFirst({ where: { id } });
    if (!run?.fileContent) continue;
    const set = eraseFromExport(run, {
      customerId,
      email,
      anonymizedEmail,
      orderNumbers,
    });
    if (set) updates.push({ table: ExportRun, id, set });
  }

  return updates;
}

/**
 * Take the customer out of a stored CSV export: their row in a customers
 * export, their email in an orders export.
 *
 * @param {{ exportType: string, fileContent: string|null, rowCount: number }} run
 * @param {{ customerId: string, email: string, anonymizedEmail: string, orderNumbers: Set<string> }} person
 * @returns {{ fileContent: string, rowCount: number } | null} null when they are not in it
 */
function eraseFromExport(
  run,
  { customerId, email, anonymizedEmail, orderNumbers }
) {
  const { headers, rows } = parseCsv(run.fileContent ?? '');
  const emailIndex = headers.indexOf('email');
  const idIndex = headers.indexOf(
    run.exportType === 'orders' ? 'order_number' : 'id'
  );
  const isTheirs = (/** @type {string[]} */ row) =>
    normalizeEmail(row[emailIndex]) === email ||
    (run.exportType === 'orders'
      ? orderNumbers.has(row[idIndex])
      : row[idIndex] === customerId);

  if (!rows.some(isTheirs)) return null;
  if (run.exportType === 'customers') {
    const kept = rows.filter((row) => !isTheirs(row));
    return { fileContent: buildCsv(headers, kept), rowCount: kept.length };
  }
  const redacted = rows.map((row) =>
    isTheirs(row) ? row.with(emailIndex, anonymizedEmail) : row
  );
  return { fileContent: buildCsv(headers, redacted), rowCount: run.rowCount };
}

/**
 * Erase a customer's personal data while preserving order integrity. Guest
 * orders, checkouts and stock alerts with the customer's email are included.
 *
 * A customer erased before the anonymised email held the whole id can be
 * erased once more, to clear what earlier versions left behind.
 *
 * @param {string} customerId
 * @returns {Promise<{ customerId: string, anonymizedEmail: string }>}
 */
export async function eraseCustomer(customerId) {
  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    columns: { id: true, email: true, erasedAt: true },
    with: { carts: { columns: { id: true } } },
  });

  if (!customer) {
    throw Object.assign(new Error('Customer not found'), { code: 'NOT_FOUND' });
  }

  // The whole id: emails are unique, and ids can share their first characters.
  const anonymizedEmail = `erased-${customerId}@${ANONYMIZED_EMAIL_DOMAIN}`;
  if (customer.erasedAt && customer.email === anonymizedEmail) {
    throw Object.assign(new Error('Customer already erased'), {
      code: 'ALREADY_ERASED',
    });
  }

  // Never an empty string: it would match every row.
  const email = normalizeEmail(customer.email) || anonymizedEmail;
  const person = { customerId, email };
  const cartIds = customer.carts.map((cart) => cart.id);
  const orders = await db.query.order.findMany({
    where: { RAW: (order) => ownedByOrGuest(order, person) },
    columns: {
      id: true,
      orderNumber: true,
      paymentIntentId: true,
      shippingAddressJson: true,
      billingAddressJson: true,
    },
  });
  const orderIds = orders.map((order) => order.id);
  const payloadUpdates = await planPayloadUpdates({
    customerId,
    email,
    anonymizedEmail,
    orders,
  });

  await db.transaction(async (tx) => {
    // Sign-in data. A pending password reset would open the account again.
    await tx
      .delete(CustomerSession)
      .where(eq(CustomerSession.customerId, customerId));
    await tx
      .delete(CustomerAccount)
      .where(eq(CustomerAccount.customerId, customerId));
    await tx
      .delete(CustomerTwoFactor)
      .where(eq(CustomerTwoFactor.customerId, customerId));
    await tx
      .delete(CustomerVerification)
      .where(
        or(
          eq(CustomerVerification.value, customerId),
          emailIs(CustomerVerification.identifier, email)
        )
      );

    // What only served the customer.
    await tx.delete(Address).where(eq(Address.customerId, customerId));
    await tx.delete(Wishlist).where(eq(Wishlist.customerId, customerId));
    await tx.delete(Review).where(eq(Review.customerId, customerId));
    await tx
      .delete(CustomerGroupMember)
      .where(eq(CustomerGroupMember.customerId, customerId));
    await tx
      .delete(CompanyMember)
      .where(eq(CompanyMember.customerId, customerId));
    await tx
      .delete(BackInStockSubscription)
      .where(
        or(
          eq(BackInStockSubscription.customerId, customerId),
          emailIs(BackInStockSubscription.email, email)
        )
      );

    // Carts, checkouts and gift cards go on without the customer.
    await tx
      .update(CheckoutSession)
      .set({
        customerId: null,
        email: null,
        shippingAddressJson: null,
        billingAddressJson: null,
        giftCardCode: null,
        vatId: null,
      })
      .where(
        or(
          ownedByOrGuest(CheckoutSession, person),
          inArray(CheckoutSession.cartId, cartIds)
        )
      );
    await tx
      .update(Cart)
      .set({ customerId: null })
      .where(eq(Cart.customerId, customerId));
    await tx
      .update(GiftCard)
      .set({ customerId: null })
      .where(eq(GiftCard.customerId, customerId));

    // Records the shop keeps, without the person.
    for (const order of orders) {
      await tx
        .update(Order)
        .set({
          email: anonymizedEmail,
          shippingAddressJson:
            anonymizeAddressJson(order.shippingAddressJson) ?? '{}',
          billingAddressJson: anonymizeAddressJson(order.billingAddressJson),
          notes: null,
        })
        .where(eq(Order.id, order.id));
    }
    await tx
      .update(Refund)
      .set({ reason: null })
      .where(inArray(Refund.orderId, orderIds));
    await tx
      .update(Return)
      .set({ reason: null })
      .where(
        or(eq(Return.customerId, customerId), inArray(Return.orderId, orderIds))
      );
    await tx
      .update(StoreCreditLedger)
      .set({ reason: null })
      .where(eq(StoreCreditLedger.customerId, customerId));
    await tx
      .update(Quote)
      .set({ notes: null })
      .where(eq(Quote.customerId, customerId));
    await tx
      .update(CampaignDelivery)
      .set({ email: anonymizedEmail })
      .where(eq(CampaignDelivery.customerId, customerId));
    await tx
      .update(AbandonedCartSend)
      .set({ email: anonymizedEmail })
      .where(
        or(
          inArray(AbandonedCartSend.cartId, cartIds),
          emailIs(AbandonedCartSend.email, email)
        )
      );
    for (const { table, id, set } of payloadUpdates) {
      await tx.update(table).set(set).where(eq(table.id, id));
    }

    await tx
      .update(Customer)
      .set({
        email: anonymizedEmail,
        emailVerified: false,
        name: null,
        image: null,
        phone: null,
        preferredLocale: null,
        consentJson: null,
        twoFactorEnabled: false,
        erasedAt: customer.erasedAt ?? new Date(),
      })
      .where(eq(Customer.id, customerId));
  });

  return { customerId, anonymizedEmail };
}
