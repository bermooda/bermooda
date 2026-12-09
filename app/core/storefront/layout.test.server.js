import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/settings/index.server.js', {
  getEnabledCurrencies: fn().mockResolvedValue(['USD']),
  getEnabledLocales: fn().mockResolvedValue(['en']),
});
await mockModule('#/libs/auth/customer/index.server.js', {
  getCustomerSession: fn(),
});
await mockModule('#/core/channels/index.server.js', {
  resolveChannelFromRequest: fn().mockResolvedValue({
    id: 'ch_1',
    handle: 'default',
    name: 'Default',
    locale: 'en',
  }),
});
await mockModule('#/core/content/index.server.js', {
  getMenuByHandle: fn().mockResolvedValue(null),
});
await mockModule('#/core/currency/index.server.js', {
  getRequestCurrency: fn().mockResolvedValue('USD'),
});
await mockModule('#/core/loyalty/index.server.js', {
  normalizeReferralCode: (code) => code.trim().toUpperCase(),
  settleReferral: fn(),
});
await mockModule('#/core/themes/index.server.js', {
  getSlotBlocksMap: fn().mockResolvedValue({}),
});
await mockModule('#/core/i18n/index.server.js', {
  loadStorefrontMessages: fn().mockResolvedValue({}),
  resolveLocale: fn().mockResolvedValue('en'),
});

const { getCustomerSession } =
  await import('#/libs/auth/customer/index.server.js');
const { settleReferral } = await import('#/core/loyalty/index.server.js');
const { loadStorefrontLayout } =
  await import('#/core/storefront/layout.server.js');

function request(url = 'http://localhost/', cookie = '') {
  return new Request(url, { headers: cookie ? { cookie } : {} });
}

describe('loadStorefrontLayout referral cookie', () => {
  beforeEach(() => {
    clearAllMocks();
    getCustomerSession.mockResolvedValue(null);
  });

  it('survives a malformed referral cookie', async () => {
    const headers = new Headers();
    const layout = await loadStorefrontLayout({
      request: request('http://localhost/', 'bermooda_ref=%E0%A4%A'),
      headers,
    });

    expect(layout).toMatchObject({ locale: 'en', currency: 'USD' });
    expect(settleReferral).not.toHaveBeenCalled();
  });

  it('stores a ?ref code for guests in an HttpOnly cookie', async () => {
    const headers = new Headers();
    await loadStorefrontLayout({
      request: request('http://localhost/?ref=summer'),
      headers,
    });

    expect(headers.get('Set-Cookie')).toContain(
      'bermooda_ref=SUMMER; Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly'
    );
  });

  it('clears the cookie once a signed-in referral is settled', async () => {
    getCustomerSession.mockResolvedValue({ user: { id: 'cust_1' } });
    settleReferral.mockResolvedValue(true);

    const headers = new Headers();
    await loadStorefrontLayout({
      request: request('http://localhost/', 'bermooda_ref=SUMMER'),
      headers,
    });

    expect(settleReferral).toHaveBeenCalledWith('SUMMER', 'cust_1');
    expect(headers.get('Set-Cookie')).toContain(
      'bermooda_ref=; Path=/; Max-Age=0'
    );
  });

  it('keeps the cookie when tracking should retry', async () => {
    getCustomerSession.mockResolvedValue({ user: { id: 'cust_1' } });
    settleReferral.mockResolvedValue(false);

    const headers = new Headers();
    await loadStorefrontLayout({
      request: request('http://localhost/', 'bermooda_ref=SUMMER'),
      headers,
    });

    expect(headers.get('Set-Cookie') ?? '').not.toContain('bermooda_ref');
  });
});
