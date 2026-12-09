// app/emails/locale.test.server.js
import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer } from '#/test/helpers/rows.js';

await mockModule('#/core/settings/index.server.js', {
  get: fn(),
  SETTING_KEYS: { DEFAULT_LOCALE: 'defaultLocale' },
});

const { get: settingsGet } = await import('#/core/settings/index.server.js');
const { resolveAuthEmailLocale } = await import('#/emails/locale.server.js');

describe('resolveAuthEmailLocale', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    settingsGet.mockResolvedValue('en');
  });

  it('uses validated settings defaultLocale when no customer preference', async () => {
    settingsGet.mockResolvedValue('de');
    await insertCustomer({ email: 'a@b.com', preferredLocale: 'fr' });
    await expect(resolveAuthEmailLocale({ email: 'a@b.com' })).resolves.toBe(
      'de'
    );
  });

  it('falls back to en when settings locale is invalid', async () => {
    settingsGet.mockResolvedValue('!!!');
    await expect(resolveAuthEmailLocale()).resolves.toBe('en');
  });

  it('falls back to en when settings locale is missing', async () => {
    settingsGet.mockResolvedValue(null);
    await expect(resolveAuthEmailLocale()).resolves.toBe('en');
  });

  it('prefers customer.preferredLocale when requested and valid', async () => {
    settingsGet.mockResolvedValue('en');
    await insertCustomer({ email: 'cust@example.com', preferredLocale: 'fr' });

    await expect(
      resolveAuthEmailLocale({
        email: 'cust@example.com',
        preferCustomerLocale: true,
      })
    ).resolves.toBe('fr');
  });

  it('uses settings when no customer has the email', async () => {
    settingsGet.mockResolvedValue('de');
    await expect(
      resolveAuthEmailLocale({
        email: 'nobody@example.com',
        preferCustomerLocale: true,
      })
    ).resolves.toBe('de');
  });

  it('ignores invalid customer preferredLocale and uses settings', async () => {
    settingsGet.mockResolvedValue('de');
    await insertCustomer({
      email: 'cust@example.com',
      preferredLocale: 'not-a-locale!!',
    });

    await expect(
      resolveAuthEmailLocale({
        email: 'cust@example.com',
        preferCustomerLocale: true,
      })
    ).resolves.toBe('de');
  });

  it('does not look up customer when preferCustomerLocale is false', async () => {
    settingsGet.mockResolvedValue('de');
    await insertCustomer({ email: 'admin@example.com', preferredLocale: 'fr' });
    await expect(
      resolveAuthEmailLocale({
        email: 'admin@example.com',
        preferCustomerLocale: false,
      })
    ).resolves.toBe('de');
  });
});
