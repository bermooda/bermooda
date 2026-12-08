import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/libs/auth/customer/index.server.js', () => ({
  getCustomerSession: vi.fn(),
}));
vi.mock('#/core/channels/index.server.js', () => ({
  resolveChannelFromRequest: vi.fn().mockResolvedValue({
    id: 'ch_1',
    handle: 'default',
    name: 'Default',
    locale: 'en',
  }),
}));
vi.mock('#/core/content/index.server.js', () => ({
  getMenuByHandle: vi.fn().mockResolvedValue(null),
}));
vi.mock('#/core/currency/index.server.js', () => ({
  getRequestCurrency: vi.fn().mockResolvedValue('USD'),
}));
vi.mock('#/core/i18n/index.server.js', () => ({
  loadStorefrontMessages: vi.fn().mockResolvedValue({}),
  resolveLocale: vi.fn().mockResolvedValue('en'),
}));
vi.mock('#/core/loyalty/index.server.js', () => ({
  normalizeReferralCode: (code) => code.trim().toUpperCase(),
  settleReferral: vi.fn(),
}));
vi.mock('#/core/settings/index.server.js', () => ({
  getEnabledCurrencies: vi.fn().mockResolvedValue(['USD']),
  getEnabledLocales: vi.fn().mockResolvedValue(['en']),
}));
vi.mock('#/core/themes/index.server.js', () => ({
  getSlotBlocksMap: vi.fn().mockResolvedValue({}),
}));

import { getCustomerSession } from '#/libs/auth/customer/index.server.js';
import { settleReferral } from '#/core/loyalty/index.server.js';
import { loadStorefrontLayout } from '#/core/storefront/layout.server.js';

function request(url = 'http://localhost/', cookie = '') {
  return new Request(url, { headers: cookie ? { cookie } : {} });
}

describe('loadStorefrontLayout referral cookie', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
