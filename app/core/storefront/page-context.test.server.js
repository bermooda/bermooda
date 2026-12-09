import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/currency/index.server.js', {
  getRequestCurrency: fn().mockResolvedValue('USD'),
});
await mockModule('#/core/themes/index.server.js', {
  preloadStorefrontTheme: fn().mockResolvedValue('default'),
  getRegisteredTheme: fn().mockReturnValue(null),
  loadThemeSettings: fn().mockResolvedValue({}),
});
await mockModule('#/core/i18n/index.server.js', {
  getRequestLocale: fn().mockResolvedValue('en'),
});

const { getRequestCurrency } = await import('#/core/currency/index.server.js');
const { getRequestLocale } = await import('#/core/i18n/index.server.js');
const { loadStorefrontPageContext, parseReturnTo } =
  await import('#/core/storefront/page-context.server.js');
const { getRegisteredTheme, loadThemeSettings, preloadStorefrontTheme } =
  await import('#/core/themes/index.server.js');

describe('storefront page context', () => {
  beforeEach(() => {
    clearAllMocks();
    preloadStorefrontTheme.mockResolvedValue('default');
    getRegisteredTheme.mockReturnValue(null);
    loadThemeSettings.mockResolvedValue({});
  });

  it('loadStorefrontPageContext resolves theme, locale, and currency', async () => {
    const request = new Request('http://localhost/');
    const context = await loadStorefrontPageContext(request);

    expect(context).toEqual({
      themeId: 'default',
      locale: 'en',
      currency: 'USD',
      themeSettings: {},
    });
    expect(preloadStorefrontTheme).toHaveBeenCalledTimes(1);
    expect(getRequestLocale).toHaveBeenCalledWith(request);
    expect(getRequestCurrency).toHaveBeenCalledWith(request);
  });

  it('includes themeSettings from the active theme manifest', async () => {
    const manifest = {
      id: '@bermooda/theme-default',
      settings: [{ key: 'accentColor', type: 'text' }],
    };
    preloadStorefrontTheme.mockResolvedValue('@bermooda/theme-default');
    getRegisteredTheme.mockReturnValue(manifest);
    loadThemeSettings.mockResolvedValue({ accentColor: '#111' });

    const ctx = await loadStorefrontPageContext(
      new Request('http://localhost/')
    );

    expect(getRegisteredTheme).toHaveBeenCalledWith('@bermooda/theme-default');
    expect(loadThemeSettings).toHaveBeenCalledWith(manifest);
    expect(ctx.themeSettings).toEqual({ accentColor: '#111' });
  });

  it('parseReturnTo accepts same-origin paths', () => {
    const formData = new FormData();
    formData.set('returnTo', '/products/shirt');
    expect(parseReturnTo(formData)).toBe('/products/shirt');
  });

  it('parseReturnTo rejects external URLs', () => {
    const formData = new FormData();
    formData.set('returnTo', 'https://evil.example/phish');
    expect(parseReturnTo(formData)).toBe('/');
  });

  for (const [value] of [
    ['//evil.example/phish'],
    ['/\\evil.example/phish'],
    ['/\t/evil.example'],
    ['/\n/evil.example'],
  ]) {
    it(`parseReturnTo rejects ${JSON.stringify(value)}, which browsers resolve off-site`, () => {
      const formData = new FormData();
      formData.set('returnTo', value);
      expect(parseReturnTo(formData)).toBe('/');
    });
  }

  it('parseReturnTo keeps query and hash', () => {
    const formData = new FormData();
    formData.set('returnTo', '/search?q=shirt#results');
    expect(parseReturnTo(formData)).toBe('/search?q=shirt#results');
  });
});
