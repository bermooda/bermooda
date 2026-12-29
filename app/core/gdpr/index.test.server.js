// app/core/gdpr/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Address,
  Cart,
  CustomerAccount,
  CustomerSession,
  CustomerTwoFactor,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertCustomer, insertOrder, insertRow } from '#/test/helpers/rows.js';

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
  beforeEach(resetDatabase);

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
    const customer = await insertCustomer({
      consentJson: '{"analytics":true}',
    });

    const summary = await getCustomerConsentSummary(customer.id);

    expect(summary.customerId).toBe(customer.id);
    expect(summary.consent.analytics).toBe(true);
    expect(summary.erasedAt).toBeNull();
  });

  it('getCustomerConsentSummary throws when customer missing', async () => {
    await expect(getCustomerConsentSummary('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('exportCustomerData bundles customer records', async () => {
    const customer = await insertCustomer({
      email: 'user@test.com',
      name: 'User',
      consentJson: '{"analytics":true}',
    });
    await insertOrder({ customerId: customer.id });
    const cart = await insertRow(Cart, {
      token: 'cart-1',
      customerId: customer.id,
    });

    const data = await exportCustomerData(customer.id);

    expect(data.customer.email).toBe('user@test.com');
    expect(data.customer.consent.analytics).toBe(true);
    expect(data.exportedAt).toBeTruthy();
    expect(data.carts.map(({ id }) => id)).toEqual([cart.id]);
    // The token opens the cart, so it stays out.
    expect(JSON.stringify(data)).not.toContain('cart-1');
    await expect(exportCustomerData('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('eraseCustomer anonymizes PII, drops sign-in data and preserves orders', async () => {
    const customer = await insertCustomer({
      email: 'jane@example.com',
      name: 'Jane',
      phone: '+1555',
    });
    const customerId = customer.id;
    await insertRow(CustomerSession, {
      customerId,
      token: 'session-token',
      expiresAt: new Date(Date.now() + 60_000),
    });
    await insertRow(CustomerAccount, {
      customerId,
      accountId: customerId,
      providerId: 'credential',
    });
    await insertRow(CustomerTwoFactor, {
      customerId,
      secret: 's',
      backupCodes: '[]',
    });
    await insertRow(Address, {
      customerId,
      firstName: 'Jane',
      lastName: 'Doe',
      line1: '123 Main',
      city: 'Springfield',
      country: 'US',
    });
    const cart = await insertRow(Cart, { token: 'cart-1', customerId });
    const order = await insertOrder({
      customerId,
      email: 'jane@example.com',
      shippingAddressJson: JSON.stringify({
        firstName: 'Jane',
        line1: '123 Main',
        country: 'US',
      }),
    });

    const result = await eraseCustomer(customerId);

    expect(result.anonymizedEmail).toContain('@anonymized.invalid');
    for (const table of [
      CustomerSession,
      CustomerAccount,
      CustomerTwoFactor,
      Address,
    ]) {
      expect(await db.$count(table)).toBe(0);
    }
    const erasedCart = await db.query.cart.findFirst({
      where: { id: cart.id },
    });
    expect(erasedCart?.customerId).toBeNull();
    const erasedOrder = await db.query.order.findFirst({
      where: { id: order.id },
    });
    expect(erasedOrder?.customerId).toBe(customerId);
    expect(erasedOrder?.email).toBe(result.anonymizedEmail);
    expect(erasedOrder?.shippingAddressJson).toContain('Anonymized');
    expect(erasedOrder?.shippingAddressJson).not.toContain('123 Main');
    const erased = await db.query.customer.findFirst({
      where: { id: customerId },
    });
    expect(erased).toMatchObject({
      email: result.anonymizedEmail,
      name: null,
      phone: null,
    });
    expect(erased?.erasedAt).toBeInstanceOf(Date);

    await expect(eraseCustomer(customerId)).rejects.toMatchObject({
      code: 'ALREADY_ERASED',
    });
  });

  it('updateCustomerConsent merges preferences', async () => {
    const customer = await insertCustomer({
      consentJson: '{"analytics":false,"marketing":true}',
    });

    const next = await updateCustomerConsent(customer.id, { analytics: true });

    expect(next).toMatchObject({ analytics: true, marketing: true });
    const summary = await getCustomerConsentSummary(customer.id);
    expect(summary.consent).toMatchObject({ analytics: true, marketing: true });
  });

  it('updateCustomerConsent throws when customer missing', async () => {
    await expect(
      updateCustomerConsent('missing', { analytics: true })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
