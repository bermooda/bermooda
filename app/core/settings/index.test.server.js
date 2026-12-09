// app/core/settings/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Setting } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow, insertRows } from '#/test/helpers/rows.js';

await mockModule('#/utils/cache/index.server.js', {
  getCachedResult: fn(async (_k, cb) => cb()),
  invalidateCacheKey: fn(),
});

const { getCachedResult, invalidateCacheKey } =
  await import('#/utils/cache/index.server.js');
const { SETTING_DEFAULTS } = await import('#/core/settings/defaults.js');
const {
  applyAdminSettingsPatch,
  get,
  getAdminSettingsSnapshot,
  getEnabledCurrencies,
  getMany,
  parseAdminSettingsPatch,
  parseCurrencySettingsInput,
  parseGeneralSettingsInput,
  parseLocaleSettingsInput,
  seedDefaults,
  set,
  setMany,
} = await import('#/core/settings/index.server.js');

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

async function storedSettings() {
  const rows = await db.query.setting.findMany();
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

describe('get', () => {
  it('calls getCachedResult with key "setting:<key>" and returns parsed JSON value', async () => {
    await insertRow(Setting, { key: 'defaultCurrency', value: '"USD"' });

    const result = await get('defaultCurrency');

    expectCalledWith(
      getCachedResult,
      'setting:defaultCurrency',
      match.any(Function)
    );
    expect(result).toBe('USD');
  });

  it('returns null when setting not found', async () => {
    const result = await get('missing');

    expect(result).toBeNull();
  });

  it('returns raw string when value is not valid JSON', async () => {
    await insertRow(Setting, { key: 'activeTheme', value: 'default' });

    const result = await get('activeTheme');

    expect(result).toBe('default');
  });
});

describe('getMany', () => {
  it('returns a map of parsed values', async () => {
    await insertRows(Setting, [
      { key: 'shopName', value: '"Acme"' },
      { key: 'defaultCurrency', value: '"EUR"' },
    ]);

    const result = await getMany(['shopName', 'defaultCurrency', 'missing']);

    expect(result).toEqual({
      shopName: 'Acme',
      defaultCurrency: 'EUR',
      missing: null,
    });
  });
});

describe('set', () => {
  it('stores JSON.stringify(value), replaces it, and invalidates cache', async () => {
    await set('defaultCurrency', 'EUR');
    await set('defaultCurrency', 'AUD');

    expect(await storedSettings()).toEqual({ defaultCurrency: '"AUD"' });
    expect(invalidateCacheKey).toHaveBeenCalledWith('setting:defaultCurrency');
  });
});

describe('setMany', () => {
  it('persists each key/value pair', async () => {
    await setMany({ shopName: 'Acme', defaultCurrency: 'USD' });

    expect(await storedSettings()).toEqual({
      shopName: '"Acme"',
      defaultCurrency: '"USD"',
    });
  });
});

describe('getEnabledCurrencies', () => {
  it('returns normalized enabled currencies', async () => {
    await insertRow(Setting, { key: 'currencies', value: '["USD","EUR"]' });

    await expect(getEnabledCurrencies()).resolves.toEqual(['USD', 'EUR']);
  });

  it('falls back to defaults when unset', async () => {
    await expect(getEnabledCurrencies()).resolves.toEqual(
      SETTING_DEFAULTS.currencies
    );
  });
});

describe('getAdminSettingsSnapshot', () => {
  it('returns normalized admin settings with defaults', async () => {
    const snapshot = await getAdminSettingsSnapshot();

    expect(snapshot.shopName).toBe('');
    expect(snapshot.defaultCurrency).toBe('USD');
    expect(snapshot.currencies).toEqual(['USD', 'EUR', 'AUD']);
    expect(snapshot.locales).toEqual(['en']);
    expect(snapshot.taxMode).toBe('exclusive');
    expect(snapshot.addressValidationProvider).toBe('noop');
    expect(snapshot.seoAllowIndexing).toBe(true);
  });
});

describe('parseGeneralSettingsInput', () => {
  it('trims shop fields', () => {
    expect(
      parseGeneralSettingsInput({
        shopName: '  Acme  ',
        contactEmail: ' hello@example.com ',
      })
    ).toEqual({
      shopName: 'Acme',
      contactEmail: 'hello@example.com',
    });
  });
});

describe('parseCurrencySettingsInput', () => {
  it('keeps default currency within enabled list', () => {
    expect(
      parseCurrencySettingsInput({
        currencies: ['EUR'],
        defaultCurrency: 'USD',
      })
    ).toEqual({
      currencies: ['EUR'],
      defaultCurrency: 'EUR',
    });
  });
});

describe('parseLocaleSettingsInput', () => {
  it('keeps default locale within enabled list', () => {
    expect(
      parseLocaleSettingsInput({
        locales: ['de'],
        defaultLocale: 'en',
      })
    ).toEqual({
      locales: ['de'],
      defaultLocale: 'de',
    });
  });
});

describe('parseAdminSettingsPatch', () => {
  it('parses grouped API payloads', () => {
    expect(parseAdminSettingsPatch({ general: { shopName: 'Acme' } })).toEqual({
      section: 'general',
      values: { shopName: 'Acme', contactEmail: '' },
    });

    expect(
      parseAdminSettingsPatch({
        tax: { mode: 'inclusive', regions: [{ country: 'US', percent: 8 }] },
      })
    ).toMatchObject({
      section: 'tax',
      values: { mode: 'inclusive' },
    });

    expect(
      parseAdminSettingsPatch({
        addressValidation: { provider: 'noop' },
      })
    ).toEqual({
      section: 'addressValidation',
      values: { provider: 'noop' },
    });
  });

  it('returns null for empty payloads', () => {
    expect(parseAdminSettingsPatch({})).toBeNull();
    expect(parseAdminSettingsPatch({ seo: {} })).toBeNull();
  });
});

describe('applyAdminSettingsPatch', () => {
  it('writes general settings', async () => {
    await applyAdminSettingsPatch({
      section: 'general',
      values: { shopName: 'Acme', contactEmail: 'hello@example.com' },
    });

    expect(await storedSettings()).toMatchObject({
      shopName: '"Acme"',
      contactEmail: '"hello@example.com"',
    });
  });
});

describe('seedDefaults', () => {
  it('writes all defaults when none exist', async () => {
    await seedDefaults();

    const stored = await storedSettings();
    expect(Object.keys(stored).sort()).toEqual(
      Object.keys(SETTING_DEFAULTS).sort()
    );
    expect(stored.defaultCurrency).toBe('"USD"');
  });

  it('skips keys that already exist', async () => {
    await insertRow(Setting, { key: 'defaultCurrency', value: '"EUR"' });

    await seedDefaults();

    const stored = await storedSettings();
    expect(Object.keys(stored)).toHaveLength(
      Object.keys(SETTING_DEFAULTS).length
    );
    expect(stored.defaultCurrency).toBe('"EUR"');
  });
});
