// app/core/gdpr/erase.test.server.js
// What the export and the erasure do with every table that holds customer data.

import { beforeEach, describe, it } from 'node:test';

import { getColumns, getTableName } from 'drizzle-orm';
import { getTableConfig as getPgTableConfig } from 'drizzle-orm/pg-core';
import { getTableConfig as getSqliteTableConfig } from 'drizzle-orm/sqlite-core';
import { expect } from 'remix/assert';

import { isPostgres } from '#/libs/db/provider/index.server.js';
import * as schema from '#/libs/db/schema/index.server.js';
import { parseCsv } from '#/core/exports/index.server.js';
import { eraseCustomer, exportCustomerData } from '#/core/gdpr/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  insertCustomer,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

const { tables } = schema;

/**
 * Every column that points to a customer or may hold personal data, and what
 * erasing the customer does with it. A new one fails the first test below:
 * decide what happens to it, handle it in erase.server.js (and
 * export.server.js), add it to `insertEverything` and describe it in
 * docs/customer-data.md.
 *
 * - `deleted`: the row goes
 * - `cleared`: the row stays, without this value
 * - `kept: …`: the value stays, for this reason
 * - `other: …`: not about customers
 *
 * @type {Record<string, Record<string, string>>}
 */
const PERSONAL_COLUMNS = {
  AbandonedCartSend: { email: 'cleared' },
  Address: {
    customerId: 'deleted',
    firstName: 'deleted',
    lastName: 'deleted',
    phone: 'deleted',
  },
  AuditLog: {
    actorEmail: 'other: staff and API keys',
    diffJson: 'cleared',
    metadataJson: 'cleared',
  },
  BackInStockSubscription: { customerId: 'deleted', email: 'deleted' },
  CampaignDelivery: {
    customerId: 'kept: campaign figures; points to the anonymised customer',
    email: 'cleared',
  },
  Cart: { customerId: 'cleared' },
  CheckoutSession: {
    customerId: 'cleared',
    email: 'cleared',
    shippingAddressJson: 'cleared',
    billingAddressJson: 'cleared',
    vatId: 'cleared',
  },
  Company: { taxId: 'kept: belongs to the company' },
  CompanyMember: { customerId: 'deleted' },
  Customer: {
    email: 'cleared',
    emailVerified: 'cleared',
    phone: 'cleared',
    consentJson: 'cleared',
  },
  CustomerAccount: { customerId: 'deleted' },
  CustomerGroupMember: { customerId: 'deleted' },
  CustomerSession: {
    customerId: 'deleted',
    ipAddress: 'deleted',
    userAgent: 'deleted',
  },
  CustomerTwoFactor: { customerId: 'deleted' },
  CustomerVerification: { identifier: 'deleted' },
  ExportRun: { fileContent: 'cleared' },
  GiftCard: { customerId: 'cleared' },
  Location: { addressJson: 'other: the shop itself' },
  LoyaltyTransaction: {
    customerId: 'kept: ledger; points to the anonymised customer',
    reason: 'kept: set by the shop code, never typed in',
  },
  Order: {
    customerId: 'kept: accounts; points to the anonymised customer',
    email: 'cleared',
    shippingAddressJson: 'cleared',
    billingAddressJson: 'cleared',
    vatId: 'kept: evidence for tax-exempt sales',
    notes: 'cleared',
  },
  Quote: {
    customerId: 'kept: belongs to the company',
    notes: 'cleared',
  },
  Referral: {
    referredCustomerId: 'kept: a reward is granted once per customer',
  },
  ReferralCode: {
    customerId: 'kept: referrals of other customers point to it',
  },
  Refund: { reason: 'cleared' },
  Return: {
    customerId: 'kept: accounts; points to the anonymised customer',
    reason: 'cleared',
  },
  Review: { customerId: 'deleted', body: 'deleted' },
  ScheduledExport: { recipientEmail: 'other: staff' },
  Session: { ipAddress: 'other: staff', userAgent: 'other: staff' },
  StoreCreditLedger: {
    customerId: 'kept: ledger; points to the anonymised customer',
    reason: 'cleared',
  },
  Subscription: {
    customerId: 'kept: billing; points to the anonymised customer',
  },
  User: { email: 'other: staff', emailVerified: 'other: staff' },
  Verification: { identifier: 'other: staff' },
  WebhookDelivery: { payload: 'cleared', responseBody: 'cleared' },
  WebhookEvent: { payload: 'cleared' },
  Wishlist: { customerId: 'deleted' },
};

const PERSONAL_COLUMN_NAME =
  /customerId$|email|phone|firstName|lastName|address|userAgent|payload|fileContent|^identifier$|^(vat|tax)Id$|^(body|responseBody|notes?|reason)$|(consent|diff|metadata)Json$/i;

const EMAIL = 'ann.lee@example.com';
/** In every value of the fixture that has to go. */
const SECRET = 'ann-secret';

/** @param {any} table */
function customerForeignKeys(table) {
  const { foreignKeys } = isPostgres()
    ? getPgTableConfig(table)
    : getSqliteTableConfig(table);
  return foreignKeys
    .map((key) => key.reference())
    .filter((reference) => getTableName(reference.foreignTable) === 'Customer')
    .flatMap((reference) => reference.columns.map((column) => column.name));
}

/** Every row of the database, by table name. */
async function dump() {
  const rows = {};
  for (const table of Object.values(tables)) {
    rows[getTableName(table)] = await db.select().from(table);
  }
  return rows;
}

/**
 * A person with a row in every table that holds customer data: `SECRET` or
 * the email is in each personal value.
 *
 * @param {{ email?: string, secret?: string }} [options]
 */
async function insertEverything({ email = EMAIL, secret = SECRET } = {}) {
  const customer = await insertCustomer({
    email,
    emailVerified: true,
    name: `${secret} name`,
    image: `https://example.com/${secret}.png`,
    phone: `${secret} phone`,
    preferredLocale: 'de',
    consentJson: JSON.stringify({ marketing: true, note: secret }),
    twoFactorEnabled: true,
  });
  const customerId = customer.id;
  const expiresAt = new Date(Date.now() + 60_000);
  const variant = await insertVariant();
  const { productId } = variant;
  const address = {
    firstName: `${secret} first`,
    lastName: `${secret} last`,
    company: secret,
    line1: `${secret} street`,
    line2: secret,
    city: `${secret} city`,
    state: secret,
    postalCode: secret,
    phone: secret,
  };
  const addressJson = JSON.stringify({
    ...address,
    country: 'DE',
    deliveryHint: secret,
  });

  await insertRow(schema.CustomerSession, {
    customerId,
    token: `${secret} session token`,
    expiresAt,
    ipAddress: secret,
    userAgent: secret,
  });
  await insertRow(schema.CustomerAccount, {
    customerId,
    accountId: customerId,
    providerId: 'credential',
    password: `${secret} password hash`,
  });
  await insertRow(schema.CustomerTwoFactor, {
    customerId,
    secret: `${secret} two-factor`,
    backupCodes: secret,
  });
  await insertRow(schema.CustomerVerification, {
    identifier: `reset-password:${secret}`,
    value: customerId,
    expiresAt,
  });
  await insertRow(schema.CustomerVerification, {
    identifier: email,
    value: secret,
    expiresAt,
  });
  await insertRow(schema.Address, { customerId, ...address, country: 'DE' });

  const cart = await insertRow(schema.Cart, {
    customerId,
    token: `${email} cart token`,
  });
  await insertRow(schema.CheckoutSession, {
    cartId: cart.id,
    customerId,
    email,
    shippingAddressJson: addressJson,
    billingAddressJson: addressJson,
    giftCardCode: `${secret} checkout gift card`,
    vatId: secret,
  });
  const guestCart = await insertRow(schema.Cart, { token: `${secret} guest` });
  await insertRow(schema.CheckoutSession, {
    cartId: guestCart.id,
    email: email.toUpperCase(),
    shippingAddressJson: addressJson,
  });

  const orderValues = {
    email,
    currency: 'EUR',
    subtotalCents: 1000,
    totalCents: 1000,
    shippingAddressJson: addressJson,
    billingAddressJson: addressJson,
    vatId: 'DE123',
    notes: secret,
  };
  const order = await insertRow(schema.Order, {
    ...orderValues,
    customerId,
    orderNumber: `${customerId}-1`,
    paymentIntentId: `pi_${customerId}`,
  });
  const guestOrder = await insertRow(schema.Order, {
    ...orderValues,
    email: email.toUpperCase(),
    orderNumber: `${customerId}-2`,
  });
  await insertRow(schema.Refund, {
    orderId: guestOrder.id,
    amountCents: 100,
    reason: secret,
  });
  await insertRow(schema.Return, {
    orderId: order.id,
    customerId,
    reason: secret,
  });

  const company = await insertRow(schema.Company, {
    name: 'Acme',
    taxId: 'DE456',
  });
  await insertRow(schema.CompanyMember, { companyId: company.id, customerId });
  await insertRow(schema.Quote, {
    quoteNumber: `Q-${customerId}`,
    companyId: company.id,
    customerId,
    notes: secret,
  });

  await insertRow(schema.Review, {
    productId,
    customerId,
    rating: 5,
    title: secret,
    body: secret,
  });
  const wishlist = await insertRow(schema.Wishlist, {
    customerId,
    name: secret,
  });
  await insertRow(schema.WishlistItem, {
    wishlistId: wishlist.id,
    variantId: variant.id,
  });
  await insertRow(schema.BackInStockSubscription, {
    variantId: variant.id,
    customerId,
    email,
  });
  const otherVariant = await insertVariant();
  await insertRow(schema.BackInStockSubscription, {
    variantId: otherVariant.id,
    email,
  });

  await insertRow(schema.StoreCreditLedger, {
    customerId,
    amountCents: 500,
    balanceAfterCents: 500,
    reason: secret,
  });
  await insertRow(schema.LoyaltyTransaction, {
    customerId,
    points: 10,
    balanceAfter: 10,
    reason: 'Order purchase',
  });
  await insertRow(schema.GiftCard, {
    customerId,
    code: `GIFT-${customerId}-9876`,
    initialBalanceCents: 1000,
    balanceCents: 700,
  });
  const referrer = await insertCustomer();
  const referrerCode = await insertRow(schema.ReferralCode, {
    customerId: referrer.id,
    code: `REF-${referrer.id}`,
  });
  await insertRow(schema.Referral, {
    referralCodeId: referrerCode.id,
    referredCustomerId: customerId,
  });
  await insertRow(schema.ReferralCode, {
    customerId,
    code: `REF-${customerId}`,
  });
  const plan = await insertRow(schema.SubscriptionPlan, {
    name: 'Coffee',
    interval: 'month',
  });
  await insertRow(schema.Subscription, { customerId, planId: plan.id });

  const group = await insertRow(schema.CustomerGroup, {
    name: 'VIP',
    handle: `vip-${customerId}`,
  });
  await insertRow(schema.CustomerGroupMember, {
    customerGroupId: group.id,
    customerId,
  });
  const segment = await insertRow(schema.MarketingSegment, {
    name: 'All',
    rulesJson: '{}',
  });
  const campaign = await insertRow(schema.MarketingCampaign, {
    segmentId: segment.id,
    name: 'Sale',
    subject: 'Sale',
    bodyHtml: '',
  });
  await insertRow(schema.CampaignDelivery, {
    campaignId: campaign.id,
    customerId,
    email,
    status: 'sent',
  });
  const [sequence] = await db
    .insert(schema.AbandonedCartSequence)
    .values({ name: 'One', stepNumber: 1, delayMinutes: 60, subject: 'Hi' })
    .onConflictDoUpdate({
      target: schema.AbandonedCartSequence.stepNumber,
      set: { name: 'One' },
    })
    .returning();
  await insertRow(schema.AbandonedCartSend, {
    cartId: guestCart.id,
    sequenceId: sequence.id,
    email,
  });

  await insertRow(schema.AuditLog, {
    actorType: 'admin',
    actorEmail: 'staff@example.com',
    action: 'customer.updated',
    entityType: 'customer',
    entityId: customerId,
    diffJson: JSON.stringify({
      before: { name: secret, phone: null },
      after: { name: secret, phone: secret, preferredLocale: 'de' },
    }),
  });
  await insertRow(schema.AuditLog, {
    actorType: 'system',
    action: 'order.created',
    entityType: 'order',
    entityId: guestOrder.id,
    metadataJson: JSON.stringify({ email, totalCents: 1000 }),
  });
  const webhook = await insertRow(schema.WebhookSubscription, {
    url: 'https://hooks.example.com',
    events: '["*"]',
    secret: 'webhook',
  });
  await insertRow(schema.WebhookDelivery, {
    subscriptionId: webhook.id,
    event: 'customer.registered',
    payload: JSON.stringify({
      event: 'customer.registered',
      data: { customerId, email, name: secret },
    }),
    responseBody: `Welcome ${email}`,
  });
  await insertRow(schema.WebhookEvent, {
    provider: 'stripe',
    eventId: `evt_${customerId}`,
    type: 'charge.succeeded',
    payload: JSON.stringify({
      data: {
        object: {
          payment_intent: `pi_${customerId}`,
          billing_details: { name: secret },
        },
      },
    }),
  });
  await insertRow(schema.ExportRun, {
    exportType: 'customers',
    status: 'completed',
    rowCount: 2,
    fileContent: [
      'id,email,name',
      `${customerId},${email},"${secret}\nLee"`,
      'other,bob@example.com,Bob',
    ].join('\n'),
  });
  await insertRow(schema.ExportRun, {
    exportType: 'orders',
    status: 'completed',
    rowCount: 2,
    fileContent: [
      'order_number,email,total_cents',
      `${order.orderNumber},${email},-1000`,
      '7,bob@example.com,500',
    ].join('\n'),
  });

  return { customer, order, guestOrder, cart };
}

/** @param {string} name */
function isKept(name, column) {
  return /^(kept|other): /.test(PERSONAL_COLUMNS[name]?.[column] ?? '');
}

describe('customer data', () => {
  beforeEach(resetDatabase);

  it('has a decision for every column with customer data', () => {
    const undecided = [];
    const found = [];
    for (const table of Object.values(tables)) {
      const name = getTableName(table);
      const foreignKeys = customerForeignKeys(table);
      for (const column of Object.keys(getColumns(table))) {
        if (
          !PERSONAL_COLUMN_NAME.test(column) &&
          !foreignKeys.includes(column)
        ) {
          continue;
        }
        found.push(`${name}.${column}`);
        const decision = PERSONAL_COLUMNS[name]?.[column] ?? '';
        if (!/^(deleted|cleared|(kept|other): .+)$/.test(decision)) {
          undecided.push(`${name}.${column}`);
        }
      }
    }
    expect(undecided).toEqual([]);

    // And none for columns that are gone.
    const decided = Object.entries(PERSONAL_COLUMNS).flatMap(
      ([name, columns]) => Object.keys(columns).map((c) => `${name}.${c}`)
    );
    expect(decided.sort()).toEqual(found.sort());
  });

  it('eraseCustomer leaves no trace of the person', async () => {
    const { customer } = await insertEverything();
    const before = await dump();
    // The fixture covers every table the list says something happens to.
    for (const [name, columns] of Object.entries(PERSONAL_COLUMNS)) {
      const isOther = Object.values(columns).every((d) => /^other/.test(d));
      if (!isOther)
        expect([name, before[name].length > 0]).toEqual([name, true]);
    }

    const { anonymizedEmail } = await eraseCustomer(customer.id);

    const after = await dump();
    for (const [name, rows] of Object.entries(after)) {
      for (const row of rows) {
        for (const [column, value] of Object.entries(row)) {
          if (isKept(name, column)) continue;
          // A cart's token is random; the fixture marks it to test the export.
          if (name === 'Cart' && column === 'token') continue;
          const text = String(value).toLowerCase();
          const where = `${name}.${column}: ${text}`;
          expect([where, text.includes(SECRET)]).toEqual([where, false]);
          expect([where, text.includes(EMAIL)]).toEqual([where, false]);
        }
      }
    }
    for (const [name, columns] of Object.entries(PERSONAL_COLUMNS)) {
      if (!Object.values(columns).includes('deleted')) continue;
      expect([name, after[name].length]).toEqual([name, 0]);
    }
    const erased = after.Customer.find(({ id }) => id === customer.id);
    expect(erased.email).toBe(anonymizedEmail);
    expect(erased.twoFactorEnabled).toBe(false);
  });

  it('eraseCustomer keeps what the accounts need', async () => {
    const { customer, order, guestOrder } = await insertEverything();

    const { anonymizedEmail } = await eraseCustomer(customer.id);

    const after = await dump();
    expect(after.Order.length).toBe(2);
    for (const row of after.Order) {
      expect(row.email).toBe(anonymizedEmail);
      expect(row.totalCents).toBe(1000);
      expect(row.vatId).toBe('DE123');
      expect(JSON.parse(row.shippingAddressJson).country).toBe('DE');
    }
    const ownOrder = after.Order.find(({ id }) => id === order.id);
    expect(ownOrder.customerId).toBe(customer.id);
    const guest = after.Order.find(({ id }) => id === guestOrder.id);
    expect(guest.customerId).toBeNull();
    expect(after.Refund[0].amountCents).toBe(100);
    expect(after.StoreCreditLedger[0].balanceAfterCents).toBe(500);
    expect(after.LoyaltyTransaction[0].balanceAfter).toBe(10);
    expect(after.GiftCard[0].balanceCents).toBe(700);
    expect(after.GiftCard[0].customerId).toBeNull();
    expect(after.Subscription.length).toBe(1);
    expect(after.Referral.length).toBe(1);

    // Log entries, deliveries and payment events stay, without the person.
    const [updated, created] = after.AuditLog.sort((a, b) =>
      b.action.localeCompare(a.action)
    );
    expect(created.action).toBe('customer.updated');
    expect(JSON.parse(created.diffJson).after.preferredLocale).toBe('de');
    expect(JSON.parse(updated.metadataJson).totalCents).toBe(1000);
    expect(JSON.parse(after.WebhookDelivery[0].payload).data.customerId).toBe(
      customer.id
    );
    expect(after.WebhookEvent[0].eventId).toBe(`evt_${customer.id}`);

    const files = Object.fromEntries(
      after.ExportRun.map((run) => [run.exportType, run])
    );
    expect(files.customers.rowCount).toBe(1);
    expect(parseCsv(files.customers.fileContent).rows).toEqual([
      ['other', 'bob@example.com', 'Bob'],
    ]);
    expect(parseCsv(files.orders.fileContent).rows).toEqual([
      [order.orderNumber, anonymizedEmail, '-1000'],
      ['7', 'bob@example.com', '500'],
    ]);
  });

  it('eraseCustomer leaves other people alone', async () => {
    // The first email is the end of the second, and `_` is a LIKE wildcard.
    const customer = await insertCustomer({ email: 'n_lee@example.com' });
    await insertEverything({ email: 'ann_lee@example.com', secret: 'ann' });
    await insertEverything({ email: 'nxlee@example.com', secret: 'nx' });
    const before = await dump();

    await eraseCustomer(customer.id);

    const after = await dump();
    const others = (rows) => rows.filter(({ id }) => id !== customer.id);
    expect(others(after.Customer)).toEqual(others(before.Customer));
    delete after.Customer;
    delete before.Customer;
    expect(after).toEqual(before);
  });

  it('eraseCustomer gives customers with similar ids their own email', async () => {
    const first = await insertCustomer({ id: 'cmabcdefg-one' });
    const second = await insertCustomer({ id: 'cmabcdefg-two' });

    const erased = [
      await eraseCustomer(first.id),
      await eraseCustomer(second.id),
    ];

    expect(new Set(erased.map((e) => e.anonymizedEmail)).size).toBe(2);
  });

  it('eraseCustomer finishes an erasure from before the whole id was used', async () => {
    const erasedAt = new Date(Date.UTC(2026, 0, 2));
    const customer = await insertCustomer({ erasedAt });
    await db
      .update(schema.Customer)
      .set({ email: `erased-${customer.id.slice(0, 8)}@anonymized.invalid` });
    const { productId } = await insertVariant();
    await insertRow(schema.Review, {
      productId,
      customerId: customer.id,
      rating: 5,
      body: SECRET,
    });

    await eraseCustomer(customer.id);

    expect(await db.$count(schema.Review)).toBe(0);
    const row = await db.query.customer.findFirst({
      where: { id: customer.id },
    });
    expect(row?.erasedAt).toEqual(erasedAt);
    await expect(eraseCustomer(customer.id)).rejects.toMatchObject({
      code: 'ALREADY_ERASED',
    });
  });

  it('eraseCustomer replaces an order address it cannot read', async () => {
    const customer = await insertCustomer();
    const order = await insertRow(schema.Order, {
      customerId: customer.id,
      orderNumber: '1',
      email: customer.email,
      currency: 'EUR',
      subtotalCents: 0,
      totalCents: 0,
      shippingAddressJson: `${SECRET} street`,
    });

    await eraseCustomer(customer.id);

    const row = await db.query.order.findFirst({ where: { id: order.id } });
    expect(row?.shippingAddressJson).not.toContain(SECRET);
  });

  it('exportCustomerData covers the customer and their guest orders', async () => {
    const { customer, order, guestOrder } = await insertEverything();

    const data = await exportCustomerData(customer.id);

    expect(data.includesGuestRecords).toBe(true);
    expect(data.orders.map(({ id }) => id).sort()).toEqual(
      [order.id, guestOrder.id].sort()
    );
    const counts = Object.fromEntries(
      Object.entries(data)
        .filter(([, value]) => Array.isArray(value))
        .map(([key, value]) => [key, value.length])
    );
    expect(counts).toEqual({
      addresses: 1,
      orders: 2,
      returns: 1,
      carts: 1,
      checkouts: 2,
      reviews: 1,
      wishlists: 1,
      backInStockSubscriptions: 2,
      storeCreditLedger: 1,
      loyaltyTransactions: 1,
      giftCards: 1,
      subscriptions: 1,
      customerGroups: 1,
      companies: 1,
      quotes: 1,
      campaignEmails: 1,
      abandonedCartEmails: 1,
      signInMethods: 1,
      sessions: 1,
    });
    expect(data.referralCode?.code).toBe(`REF-${customer.id}`);
  });

  it('exportCustomerData leaves out what gives access', async () => {
    const { customer } = await insertEverything();

    const text = JSON.stringify(await exportCustomerData(customer.id));

    for (const secret of [
      'cart token',
      'session token',
      'password hash',
      'two-factor',
      'reset-password',
      'checkout gift card',
      `GIFT-${customer.id}-9876`,
    ]) {
      expect([secret, text.includes(secret)]).toEqual([secret, false]);
    }
    expect(text).toContain('"codeLastFour":"9876"');
  });

  it('exportCustomerData leaves guest rows out until the email is verified', async () => {
    const { customer, order } = await insertEverything();
    await db.update(schema.Customer).set({ emailVerified: false });

    const data = await exportCustomerData(customer.id);

    expect(data.includesGuestRecords).toBe(false);
    expect(data.orders.map(({ id }) => id)).toEqual([order.id]);
    expect(data.checkouts.length).toBe(1);
    expect(data.backInStockSubscriptions.length).toBe(1);
    expect(data.abandonedCartEmails).toEqual([]);
  });
});
