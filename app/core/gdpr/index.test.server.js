// app/core/gdpr/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mockTx = {
  customerSession: { deleteMany: fn() },
  customerAccount: { deleteMany: fn() },
  customerTwoFactor: { deleteMany: fn() },
  address: { deleteMany: fn() },
  cart: { updateMany: fn() },
  order: { update: fn() },
  customer: { update: fn() },
};

await mockModule('#/libs/prisma.server.js', {
  default: {
    customer: {
      findUnique: fn(),
      update: fn(),
    },
    order: {
      findMany: fn(),
    },
    $transaction: fn(async (fn) => fn(mockTx)),
  },
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const {
  DEFAULT_CONSENT,
  parseConsent,
  parseConsentCookie,
  buildConsentCookieValue,
  hasMarketingConsent,
  parseUpdateConsentInput,
  parseUpdateConsentFormData,
  getCustomerConsentSummary,
  exportCustomerData,
  eraseCustomer,
  updateCustomerConsent,
} = await import('#/core/gdpr/index.server.js');

describe('gdpr', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('parseConsent returns defaults when empty', () => {
    expect(parseConsent(null)).toEqual(DEFAULT_CONSENT);
  });

  it('hasMarketingConsent reads stored consent', () => {
    expect(hasMarketingConsent('{"marketing":true}')).toBe(true);
    expect(hasMarketingConsent(null)).toBe(false);
  });

  it('parseUpdateConsentInput only includes provided fields', () => {
    expect(parseUpdateConsentInput({ analytics: true })).toEqual({
      analytics: true,
    });
    expect(parseUpdateConsentInput({ marketing: 'true' })).toEqual({
      marketing: true,
    });
  });

  it('parseUpdateConsentFormData treats missing checkboxes as false', () => {
    const formData = new FormData();
    formData.set('analytics', 'on');

    expect(parseUpdateConsentFormData(formData)).toEqual({
      analytics: true,
      marketing: false,
    });
  });

  it('parseConsentCookie decodes cookie JSON', () => {
    const value = buildConsentCookieValue({
      analytics: true,
      marketing: false,
    });
    const parsed = parseConsentCookie(value);
    expect(parsed.analytics).toBe(true);
    expect(parsed.marketing).toBe(false);
    expect(parsed.updatedAt).toBeTruthy();
  });

  it('getCustomerConsentSummary returns parsed consent', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'c1',
      consentJson: '{"analytics":true}',
      erasedAt: null,
    });

    const summary = await getCustomerConsentSummary('c1');

    expect(summary.customerId).toBe('c1');
    expect(summary.consent.analytics).toBe(true);
    expect(summary.erasedAt).toBeNull();
  });

  it('getCustomerConsentSummary throws when customer missing', async () => {
    prisma.customer.findUnique.mockResolvedValue(null);

    await expect(getCustomerConsentSummary('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('exportCustomerData bundles customer records', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'c1',
      email: 'user@test.com',
      name: 'User',
      phone: null,
      preferredLocale: 'en',
      emailVerified: true,
      consentJson: '{"analytics":true}',
      createdAt: new Date('2026-01-01'),
      erasedAt: null,
      addresses: [],
      orders: [],
      carts: [],
      sessions: [],
    });

    const data = await exportCustomerData('c1');

    expect(data.customer.email).toBe('user@test.com');
    expect(data.customer.consent.analytics).toBe(true);
    expect(data.exportedAt).toBeTruthy();
  });

  it('eraseCustomer anonymizes PII and preserves orders', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      id: 'cust-abc12345',
      erasedAt: null,
    });
    prisma.order.findMany.mockResolvedValue([
      {
        id: 'o1',
        shippingAddressJson: JSON.stringify({
          firstName: 'Jane',
          line1: '123 Main',
          country: 'US',
        }),
        billingAddressJson: null,
      },
    ]);

    const result = await eraseCustomer('cust-abc12345');

    expect(result.anonymizedEmail).toContain('@anonymized.invalid');
    expect(mockTx.customerSession.deleteMany).toHaveBeenCalled();
    expect(mockTx.address.deleteMany).toHaveBeenCalled();
    expectCalledWith(mockTx.order.update, {
      where: { id: 'o1' },
      data: match.objectContaining({
        email: result.anonymizedEmail,
        shippingAddressJson: match.stringContaining('Anonymized'),
      }),
    });
    expectCalledWith(mockTx.customer.update, {
      where: { id: 'cust-abc12345' },
      data: match.objectContaining({
        email: result.anonymizedEmail,
        name: null,
        erasedAt: match.any(Date),
      }),
    });
  });

  it('updateCustomerConsent merges preferences', async () => {
    prisma.customer.findUnique.mockResolvedValue({
      consentJson: '{"analytics":false,"marketing":false}',
    });
    prisma.customer.update.mockResolvedValue({});

    const next = await updateCustomerConsent('c1', { analytics: true });

    expect(next.analytics).toBe(true);
    expect(prisma.customer.update).toHaveBeenCalled();
  });

  it('updateCustomerConsent throws when customer missing', async () => {
    prisma.customer.findUnique.mockResolvedValue(null);

    await expect(
      updateCustomerConsent('missing', { analytics: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
