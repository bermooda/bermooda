// Snapshots the HTML every email template renders, one file per fixture in
// `__snapshots__/`, as a canonical tree (`htmlTree`): elements, sorted
// attributes, inline styles, exact text and conditional comments. Email
// clients are unforgiving, so a template change shows up as a reviewable diff
// of what is sent, whichever renderer produced it.

import { after, before, describe, it, mock } from 'node:test';
import { fileURLToPath } from 'node:url';

import { htmlTree } from '#/test/helpers/html-tree.js';
import { mockModule } from '#/test/helpers/mock.js';

await mockModule('#/libs/config/index.js', {
  default: { baseUrl: 'https://shop.example' },
  PLATFORM_NAME: 'bermooda',
});

const { renderEmail } = await import('#/emails/render.server.js');
const { default: AbandonedCartEmail } =
  await import('#/emails/shop/abandoned-cart.jsx');
const { default: BackInStockEmail } =
  await import('#/emails/shop/back-in-stock.jsx');
const { default: CustomerWelcomeEmail } =
  await import('#/emails/shop/customer-welcome.jsx');
const { default: ExportReadyEmail } =
  await import('#/emails/shop/export-ready.jsx');
const { default: OrderConfirmationEmail } =
  await import('#/emails/shop/order-confirmation.jsx');
const { default: OrderDeliveredEmail } =
  await import('#/emails/shop/order-delivered.jsx');
const { default: OrderRefundedEmail } =
  await import('#/emails/shop/order-refunded.jsx');
const { default: OrderShippedEmail } =
  await import('#/emails/shop/order-shipped.jsx');
const { default: PasswordResetAdminEmail } =
  await import('#/emails/shop/password-reset-admin.jsx');
const { default: PasswordResetCustomerEmail } =
  await import('#/emails/shop/password-reset-customer.jsx');
const { default: ReturnReceivedEmail } =
  await import('#/emails/shop/return-received.jsx');
const { default: StaffInviteEmail } =
  await import('#/emails/shop/staff-invite.jsx');
const { default: ResetPasswordTemplate } =
  await import('#/emails/templates/reset-password.server.jsx');
const { default: TwoFactorOtpTemplate } =
  await import('#/emails/templates/two-factor-otp.server.jsx');
const { default: VerifyEmailTemplate } =
  await import('#/emails/templates/verify-email.server.jsx');
const { default: WelcomeEmail } =
  await import('#/emails/templates/welcome.server.jsx');

const lines = [
  { title: 'Linen shirt', quantity: 2, priceCents: 4500, totalCents: 9000 },
  {
    title: 'Wool <scarf> & "hat"',
    quantity: 1,
    priceCents: 2999,
    totalCents: 2999,
  },
];

/** @type {Array<[name: string, Template: Function, props: object]>} */
const FIXTURES = [
  [
    'abandoned-cart',
    AbandonedCartEmail,
    {
      name: 'Ada',
      brandName: 'Shop & Co',
      cartUrl: 'https://shop.example/cart?token=abc&x=1',
      currency: 'EUR',
      lines: [
        { title: 'Linen shirt', quantity: 2, priceCentsSnapshot: 4500 },
        { title: 'Mug', quantity: 1, priceCentsSnapshot: 1250 },
      ],
    },
  ],
  ['abandoned-cart-defaults', AbandonedCartEmail, {}],
  ['back-in-stock', BackInStockEmail, { variant: { sku: 'SKU 1/2' } }],
  ['back-in-stock-defaults', BackInStockEmail, { brandName: 'Shop' }],
  [
    'customer-welcome',
    CustomerWelcomeEmail,
    { name: 'Ada', shopName: 'Shop', accountUrl: 'https://shop.example/me' },
  ],
  ['customer-welcome-defaults', CustomerWelcomeEmail, {}],
  [
    'export-ready',
    ExportReadyEmail,
    {
      brandName: 'Shop',
      label: 'Weekly orders',
      rowCount: 42,
      downloadUrl: 'https://shop.example/admin/reports/export?runId=1',
    },
  ],
  [
    'order-confirmation',
    OrderConfirmationEmail,
    {
      name: 'Ada',
      brandName: 'Shop',
      orderNumber: 'BM-1001',
      orderUrl: 'https://shop.example/account/orders/1',
      lines,
      subtotalCents: 11999,
      shippingCents: 500,
      taxCents: 960,
      discountCents: 1000,
      totalCents: 12459,
      currency: 'USD',
    },
  ],
  [
    'order-confirmation-de',
    OrderConfirmationEmail,
    {
      locale: 'de',
      name: 'Ada',
      orderNumber: 'BM-1002',
      lines: lines.slice(0, 1),
      subtotalCents: 9000,
      totalCents: 9000,
      currency: 'EUR',
    },
  ],
  ['order-delivered', OrderDeliveredEmail, { orderNumber: 'BM-1001' }],
  [
    'order-refunded',
    OrderRefundedEmail,
    { orderNumber: 'BM-1001', amountCents: 1999, currency: 'GBP' },
  ],
  [
    'order-shipped',
    OrderShippedEmail,
    {
      orderNumber: 'BM-1001',
      carrier: 'DHL',
      trackingNumber: '00340434',
      trackingUrl: 'https://track.example/00340434',
    },
  ],
  ['order-shipped-minimal', OrderShippedEmail, { orderNumber: 'BM-1003' }],
  [
    'password-reset-admin',
    PasswordResetAdminEmail,
    { name: 'Ada', resetUrl: 'https://shop.example/admin/reset?t=1' },
  ],
  [
    'password-reset-customer',
    PasswordResetCustomerEmail,
    {
      locale: 'fr',
      name: 'Ada',
      brandName: 'Boutique',
      resetUrl: 'https://shop.example/account/reset?t=1',
    },
  ],
  ['return-received', ReturnReceivedEmail, { orderNumber: 'BM-1001' }],
  [
    'staff-invite',
    StaffInviteEmail,
    { name: 'Grace', inviteUrl: 'https://shop.example/admin/invite?t=1' },
  ],
  [
    'auth-reset-password',
    ResetPasswordTemplate,
    { name: 'Ada', resetUrl: 'https://shop.example/reset?t=1' },
  ],
  [
    'auth-two-factor-otp',
    TwoFactorOtpTemplate,
    { locale: 'de', name: 'Ada', otp: '123456' },
  ],
  [
    'auth-verify-email',
    VerifyEmailTemplate,
    { name: 'Ada', verificationUrl: 'https://shop.example/verify?t=1' },
  ],
  [
    'auth-welcome',
    WelcomeEmail,
    { name: 'Ada', getStartedUrl: 'https://shop.example/account' },
  ],
];

describe('email templates', () => {
  before(() => {
    // The footer prints the current year.
    mock.timers.enable({
      apis: ['Date'],
      now: new Date('2026-06-15T12:00:00Z'),
    });
  });
  after(() => {
    mock.timers.reset();
  });

  for (const [name, Template, props] of FIXTURES) {
    it(`renders ${name}`, async (t) => {
      const html = await renderEmail(Template, props);
      // Update with `npm run test -- app/emails --test-update-snapshots`.
      t.assert.fileSnapshot(
        htmlTree(html),
        fileURLToPath(new URL(`./__snapshots__/${name}.txt`, import.meta.url)),
        { serializers: [(tree) => tree] }
      );
    });
  }
});
