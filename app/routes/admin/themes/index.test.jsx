import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/core/themes/index.server', () => ({
  getRegisteredTheme: vi.fn(),
  listRegisteredThemes: vi.fn(() => []),
  listSkippedThemes: vi.fn(() => []),
  loadThemeSettings: vi.fn(async () => ({})),
  resolveActiveTheme: vi.fn(async () => null),
  saveThemeSettings: vi.fn(),
  setActiveTheme: vi.fn(),
}));

vi.mock('#/core/settings/index.server', () => ({
  get: vi.fn(async () => null),
}));

import { listSkippedThemes } from '#/core/themes/index.server';

import { loader } from '#/routes/admin/themes';

describe('admin themes loader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists the installed themes that discovery skipped', async () => {
    const skipped = {
      folder: 'aurora',
      id: '@acme/theme-aurora',
      title: 'Aurora',
      version: '2.0.0',
      reason: 'incompatible',
      message: 'theme "aurora" requires bermooda >=9.0.0 (shop is 0.13.0)',
    };
    vi.mocked(listSkippedThemes).mockReturnValueOnce([skipped]);

    const data = await loader();

    expect(data.skippedThemes).toEqual([skipped]);
  });

  it('returns an empty list when every theme loaded', async () => {
    const data = await loader();

    expect(data.skippedThemes).toEqual([]);
  });
});
