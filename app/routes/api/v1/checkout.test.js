import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { __resetRateLimits } from '#/utils/rate-limit/index.server.js';
import {
  Cart,
  CartLine,
  CheckoutSession,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

await mockModule(
  '#/libs/auth/customer/index.server.js',
  { getCustomerSession: fn() },
  { actual: true }
);

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const { noopProvider, registerProvider: registerAddressValidation } =
  await import('#/core/address-validation/index.server.js');
const { createApiKey } = await import('#/core/api-keys/index.server.js');
const { registerProvider } = await import('#/core/shipping/index.server.js');
const { issueStoreCredit } =
  await import('#/core/store-credit/index.server.js');
const { registerProvider: registerTax, simplePercentProvider } =
  await import('#/core/tax/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const HOME = { id: 'home', name: 'Home delivery', priceCents: 700 };
const ABROAD = { id: 'abroad', name: 'International', priceCents: 2500 };

const address = (country) =>
  JSON.stringify({
    firstName: 'Ada',
    lastName: 'Lovelace',
    line1: '1 Main St',
    city: 'Town',
    postalCode: '1000',
    country,
  });

async function insertSession(values = {}) {
  const cart = await insertRow(Cart, { token: crypto.randomUUID() });
  const variant = await insertVariant();
  await insertRow(CartLine, {
    cartId: cart.id,
    variantId: variant.id,
    priceCentsSnapshot: 5000,
    quantity: 1,
    titleSnapshot: 'Lamp',
  });
  return insertRow(CheckoutSession, {
    cartId: cart.id,
    step: 'checkout',
    ...values,
  });
}

const findSession = (id) =>
  db.query.checkoutSession.findFirst({ where: { id } });

const update = (id, json, headers) =>
  fetchApp(`/api/v1/checkout/${id}/update`, { json, headers });

function signIn(customer) {
  getCustomerSession.mockResolvedValue({ user: { id: customer.id } });
}

async function apiKeyHeaders(scopes) {
  const { key } = await createApiKey({ label: 'Headless server', scopes });
  return { Authorization: `Bearer ${key}` };
}

beforeEach(async () => {
  await resetDatabase();
  __resetRateLimits();
  clearAllMocks();
  getCustomerSession.mockResolvedValue(null);
  registerAddressValidation('noop', noopProvider);
  registerProvider('flat_rate', {
    getQuotes: async ({ shippingAddress }) =>
      shippingAddress.country === 'US' ? [HOME] : [ABROAD],
  });
  registerTax('simple_percent', simplePercentProvider);
});

for (const [name, path, body] of [
  ['POST /api/v1/cart', '/api/v1/cart', async () => ({ currency: 'USD' })],
  [
    'POST /api/v1/checkout',
    '/api/v1/checkout',
    async () => {
      const cart = await insertRow(Cart, { token: crypto.randomUUID() });
      return { cartToken: cart.token };
    },
  ],
]) {
  describe(`${name}: customerId`, () => {
    const send = async (customerId, headers) =>
      fetchApp(path, { json: { ...(await body()), customerId }, headers });
    const created = async (response) => {
      const data = await response.json();
      return data.cart ?? data.session;
    };

    it('is refused without proof', async () => {
      const customer = await insertCustomer();

      const response = await send(customer.id);

      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('CUSTOMER_NOT_AUTHORIZED');
    });

    it('is refused for another signed-in customer', async () => {
      const [customer, other] = [
        await insertCustomer(),
        await insertCustomer(),
      ];
      signIn(other);

      expect((await send(customer.id)).status).toBe(403);
    });

    it("is accepted with the customer's session", async () => {
      const customer = await insertCustomer();
      signIn(customer);

      const response = await send(customer.id);

      expect(response.status).toBe(201);
      expect((await created(response)).customerId).toBe(customer.id);
    });

    it('is accepted with an API key that can write orders', async () => {
      const customer = await insertCustomer();

      const allowed = await send(
        customer.id,
        await apiKeyHeaders(['orders:write'])
      );
      const refused = await send(
        customer.id,
        await apiKeyHeaders(['products:write'])
      );
      const unknown = await send(customer.id, {
        Authorization: 'Bearer berm_nope',
      });

      expect(allowed.status).toBe(201);
      expect((await created(allowed)).customerId).toBe(customer.id);
      expect(refused.status).toBe(403);
      expect(unknown.status).toBe(403);
    });

    it('is optional', async () => {
      const response = await send(undefined);

      expect(response.status).toBe(201);
      expect((await created(response)).customerId).toBeNull();
    });
  });
}

describe('POST /api/v1/checkout/:id/update', () => {
  it("stores the shop's own quote for the requested shipping option", async () => {
    const session = await insertSession();

    const response = await update(session.id, {
      shippingAddressJson: address('US'),
      shippingOptionJson: JSON.stringify({ ...HOME, priceCents: 1 }),
      paymentProvider: 'manual',
    });

    expect(response.status).toBe(200);
    const { session: updated } = await response.json();
    expect(updated.totals.shippingCents).toBe(700);
    expect(updated.paymentProvider).toBe('manual');
    expect(JSON.parse(updated.shippingOptionJson)).toEqual(HOME);
  });

  it('refuses an option the shop does not offer, and stores nothing', async () => {
    const session = await insertSession();

    const response = await update(session.id, {
      email: 'ada@example.com',
      shippingAddressJson: address('US'),
      shippingOptionJson: '{"id":"made-up","priceCents":0}',
    });

    expect(response.status).toBe(422);
    expect((await response.json()).code).toBe('SHIPPING_OPTION_UNAVAILABLE');
    expect(await findSession(session.id)).toMatchObject({
      email: null,
      shippingAddressJson: null,
      shippingOptionJson: null,
    });
  });

  it('needs an address for a shipping option, sent now or before', async () => {
    const session = await insertSession();
    const option = { shippingOptionJson: '{"id":"home"}' };

    const early = await update(session.id, option);
    await update(session.id, { shippingAddressJson: address('US') });
    const later = await update(session.id, option);

    expect(early.status).toBe(422);
    expect((await early.json()).code).toBe('MISSING_SHIPPING_ADDRESS');
    expect(later.status).toBe(200);
  });

  it('drops the stored option when a new address does not offer it', async () => {
    const session = await insertSession({
      shippingAddressJson: address('US'),
      shippingOptionJson: JSON.stringify(HOME),
    });

    const response = await update(session.id, {
      shippingAddressJson: address('FR'),
    });

    expect(response.status).toBe(200);
    expect((await findSession(session.id)).shippingOptionJson).toBeNull();
  });

  it('keeps the stored address and option for other fields', async () => {
    const session = await insertSession({
      shippingAddressJson: address('US'),
      shippingOptionJson: JSON.stringify(HOME),
    });

    await update(session.id, { email: 'ada@example.com', vatId: 'DE1' });

    expect(await findSession(session.id)).toMatchObject({
      email: 'ada@example.com',
      vatId: 'DE1',
      shippingAddressJson: address('US'),
      shippingOptionJson: JSON.stringify(HOME),
    });
  });

  it('ignores taxExempt and other fields that are not the caller’s', async () => {
    const session = await insertSession();
    const customer = await insertCustomer();

    const response = await update(session.id, {
      taxExempt: true,
      customerId: customer.id,
      paymentIntentId: 'pi_1',
    });

    expect(response.status).toBe(200);
    expect(await findSession(session.id)).toMatchObject({
      taxExempt: false,
      customerId: null,
      paymentIntentId: null,
    });
  });

  it("spends store credit only for the session's own customer", async () => {
    const customer = await insertCustomer();
    await issueStoreCredit(customer.id, { amountCents: 2000 });
    const session = await insertSession({ customerId: customer.id });

    const refused = await update(session.id, { storeCreditCents: 2000 });
    expect(refused.status).toBe(403);
    expect((await findSession(session.id)).storeCreditCents).toBe(0);

    signIn(customer);
    const accepted = await update(session.id, { storeCreditCents: 2000 });
    expect(accepted.status).toBe(200);
    expect((await accepted.json()).session.totals.totalCents).toBe(3000);
  });

  it('answers 422 for malformed fields', async () => {
    const session = await insertSession();

    for (const body of [
      { shippingAddressJson: 'not json' },
      { billingAddressJson: '[1]' },
      { shippingOptionJson: '"home"' },
      { storeCreditCents: -1 },
      { loyaltyPointsCents: '100' },
    ]) {
      const response = await update(session.id, body);
      expect(response.status).toBe(422);
      expect((await response.json()).code).toBe('INVALID_FIELD');
    }
  });
});
