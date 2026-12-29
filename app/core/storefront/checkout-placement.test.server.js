// The checkout page's actions against the real checkout, order and shipping
// code (`checkout.test.server.js` mocks them).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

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
await mockModule(
  '#/emails/index.server.jsx',
  { sendOrderConfirmationEmail: fn() },
  { actual: true }
);
await mockModule('#/core/storefront/page-context.server.js', {
  loadStorefrontPageContext: fn(async () => ({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
  })),
});

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const { noopProvider, registerProvider: registerAddressValidation } =
  await import('#/core/address-validation/index.server.js');
const { registerProvider: registerPayment } =
  await import('#/core/payments/index.server.js');
const { manualProvider } =
  await import('#/core/payments/manual/index.server.js');
const { registerProvider: registerShipping } =
  await import('#/core/shipping/index.server.js');
const { getStoreCreditBalance, issueStoreCredit } =
  await import('#/core/store-credit/index.server.js');
const { checkoutPageAction, loadThankYouPage } =
  await import('#/core/storefront/checkout.server.js');
const { registerProvider: registerTax } =
  await import('#/core/tax/index.server.js');

const HOME = { id: 'home', name: 'Home delivery', priceCents: 700 };
let successUrl;

const FORM = {
  intent: 'place-order',
  email: 'ada@example.com',
  firstName: 'Ada',
  lastName: 'Lovelace',
  line1: '1 Main St',
  city: 'Town',
  postalCode: '1000',
  country: 'US',
  shippingOptionId: 'home',
  paymentProvider: 'manual',
};

/** A checkout session on a cart with one 5000-cent line. */
async function insertSession(values = {}) {
  const cart = await insertRow(Cart, { token: crypto.randomUUID() });
  const variant = await insertVariant({ inventoryCount: 5 });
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

async function submit(session, fields = {}) {
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...FORM, ...fields })) {
    body.set(name, value);
  }
  const headers = new Headers();
  const result = await checkoutPageAction({
    request: new Request('http://shop.test/checkout', {
      method: 'POST',
      headers: { cookie: `checkout_session=${session.id}` },
      body,
    }),
    headers,
  });
  const [order] = await db.query.order.findMany();
  return { result, headers, order };
}

function openThankYou(url, cookie) {
  const { pathname } = new URL(url);
  return loadThankYouPage({
    request: new Request(url, { headers: cookie ? { cookie } : {} }),
    params: { orderNumber: pathname.split('/').pop() },
    headers: new Headers(),
  });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  getCustomerSession.mockResolvedValue(null);
  registerAddressValidation('noop', noopProvider);
  registerPayment('manual', manualProvider);
  registerPayment('hosted', {
    name: 'Hosted',
    requiresRedirect: true,
    createCheckoutSession: async (params) => {
      successUrl = params.successUrl;
      return { id: 'hosted_1', url: 'https://pay.example/1' };
    },
    verifyWebhook: async () => ({}),
    handleWebhookEvent: async () => ({}),
  });
  registerShipping('flat_rate', {
    getQuotes: async ({ shippingAddress }) =>
      shippingAddress.country === 'US' ? [HOME] : [],
  });
  registerTax('simple_percent', {
    compute: async () => ({ taxCents: 500, rate: 0.1 }),
  });
});

describe('placing an order', () => {
  it('shows the confirmation to the browser that placed it, and to nobody else', async () => {
    const { result, headers, order } = await submit(await insertSession());

    expect(result.status).toBe(302);
    const url = result.headers.get('Location');
    expect(url).toBe(`http://shop.test/thank-you/${order.orderNumber}`);

    const stranger = await openThankYou(url);
    const buyer = await openThankYou(
      url,
      headers.get('Set-Cookie').split(';')[0]
    );

    expect(stranger.status).toBe(404);
    expect(buyer.order.id).toBe(order.id);
  });

  it('returns from the payment page with a link that opens in any browser', async () => {
    const { result } = await submit(await insertSession(), {
      paymentProvider: 'hosted',
    });

    expect(result.headers.get('Location')).toBe('https://pay.example/1');
    expect((await openThankYou(successUrl)).order.lines).toHaveLength(1);
  });

  it('does not let shoppers exempt themselves from tax', async () => {
    const { order } = await submit(await insertSession(), { taxExempt: 'on' });

    expect(order).toMatchObject({
      taxExempt: false,
      taxCents: 500,
      totalCents: 6200,
    });
  });

  it('keeps an exemption the shop set on the session', async () => {
    const { order } = await submit(await insertSession({ taxExempt: true }));

    expect(order).toMatchObject({ taxExempt: true, taxCents: 0 });
  });

  it('refuses a stored shipping option the shop does not offer for the address', async () => {
    const session = await insertSession({
      shippingOptionJson: '{"id":"old","priceCents":0}',
    });

    const unknown = await submit(session, { shippingOptionId: 'old' });
    const elsewhere = await submit(session, { country: 'FR' });

    expect(unknown.result.error).toMatch(/no longer available/);
    expect(elsewhere.result.error).toMatch(/no longer available/);
    expect(elsewhere.order).toBe(undefined);
  });

  it("spends a session customer's store credit only when they are signed in", async () => {
    const customer = await insertCustomer();
    await issueStoreCredit(customer.id, { amountCents: 1000 });
    const fields = { useStoreCredit: 'on' };

    const guest = await submit(
      await insertSession({ customerId: customer.id }),
      fields
    );
    expect(guest.order.storeCreditCents).toBe(0);
    expect(await getStoreCreditBalance(customer.id)).toBe(1000);

    await resetDatabase();
    const buyer = await insertCustomer();
    await issueStoreCredit(buyer.id, { amountCents: 1000 });
    getCustomerSession.mockResolvedValue({ user: { id: buyer.id } });
    const signedIn = await submit(
      await insertSession({ customerId: buyer.id }),
      fields
    );
    expect(signedIn.order.storeCreditCents).toBe(1000);
    expect(await getStoreCreditBalance(buyer.id)).toBe(0);
  });
});
