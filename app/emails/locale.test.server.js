// app/emails/locale.test.server.js
import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/settings/index.server.js', {
  get: fn(),
  SETTING_KEYS: { DEFAULT_LOCALE: 'defaultLocale' },
});

await mockModule('#/libs/prisma.server.js', {
  default: {
    customer: {
      findUnique: fn(),
    },
  },
});

const { default: prisma } = await import('#/libs/prisma.server.js');
const { get: settingsGet } = await import('#/core/settings/index.server.js');
const { resolveAuthEmailLocale } = await import('#/emails/locale.server.js');

describe('resolveAuthEmailLocale', () => {
  beforeEach(() => {
    clearAllMocks();
    settingsGet.mockResolvedValue('en');
    prisma.customer.findUnique.mockResolvedValue(null);
  });

  it('uses validated settings defaultLocale when no customer preference', async () => {
    settingsGet.mockResolvedValue('de');
    await expect(resolveAuthEmailLocale({ email: 'a@b.com' })).resolves.toBe(
      'de'
    );
    expect(prisma.customer.findUnique).not.toHaveBeenCalled();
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
    prisma.customer.findUnique.mockResolvedValue({ preferredLocale: 'fr' });

    await expect(
      resolveAuthEmailLocale({
        email: 'cust@example.com',
        preferCustomerLocale: true,
      })
    ).resolves.toBe('fr');

    expect(prisma.customer.findUnique).toHaveBeenCalledWith({
      where: { email: 'cust@example.com' },
      select: { preferredLocale: true },
    });
  });

  it('ignores invalid customer preferredLocale and uses settings', async () => {
    settingsGet.mockResolvedValue('de');
    prisma.customer.findUnique.mockResolvedValue({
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
    await expect(
      resolveAuthEmailLocale({
        email: 'admin@example.com',
        preferCustomerLocale: false,
      })
    ).resolves.toBe('de');
    expect(prisma.customer.findUnique).not.toHaveBeenCalled();
  });
});
