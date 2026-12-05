// Snapshots the HTML every email template renders, one file per fixture in
// `__snapshots__/`, as a canonical tree (`htmlTree`): elements, sorted
// attributes, inline styles, exact text and conditional comments. Email
// clients are unforgiving, so a template change shows up as a reviewable diff
// of what is sent, whichever renderer produced it.

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { renderEmail } from '#/emails/render.server';
import AbandonedCartEmail from '#/emails/shop/abandoned-cart';
import BackInStockEmail from '#/emails/shop/back-in-stock';
import CustomerWelcomeEmail from '#/emails/shop/customer-welcome';
import OrderConfirmationEmail from '#/emails/shop/order-confirmation';
import OrderDeliveredEmail from '#/emails/shop/order-delivered';
import OrderRefundedEmail from '#/emails/shop/order-refunded';
import OrderShippedEmail from '#/emails/shop/order-shipped';
import PasswordResetAdminEmail from '#/emails/shop/password-reset-admin';
import PasswordResetCustomerEmail from '#/emails/shop/password-reset-customer';
import ReturnReceivedEmail from '#/emails/shop/return-received';
import StaffInviteEmail from '#/emails/shop/staff-invite';
import ResetPasswordTemplate from '#/emails/templates/reset-password.server';
import TwoFactorOtpTemplate from '#/emails/templates/two-factor-otp.server';
import VerifyEmailTemplate from '#/emails/templates/verify-email.server';
import WelcomeEmail from '#/emails/templates/welcome.server';

import { htmlTree } from '#/test/helpers/html-tree';

vi.mock('#/libs/config', () => ({
  default: { baseUrl: 'https://shop.example' },
  PLATFORM_NAME: 'bermooda',
}));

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
  beforeAll(() => {
    // The footer prints the current year.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-15T12:00:00Z'));
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  it.each(FIXTURES)('renders %s', async (name, Template, props) => {
    const html = await renderEmail(Template, props);
    await expect(htmlTree(html)).toMatchFileSnapshot(
      `./__snapshots__/${name}.txt`
    );
  });
});
