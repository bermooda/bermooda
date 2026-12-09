import path from 'node:path';
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { resolveLocalSqlitePath } from './local-db.mjs';

describe('resolveLocalSqlitePath', () => {
  it('resolves file: URLs against the shop root', () => {
    expect(resolveLocalSqlitePath('/shop', 'file:./db/dev.db')).toBe(
      path.resolve('/shop/db/dev.db')
    );
    expect(resolveLocalSqlitePath('/shop', 'file:/data/sqlite.db')).toBe(
      '/data/sqlite.db'
    );
  });

  it('refuses non-SQLite databases', () => {
    expect(() =>
      resolveLocalSqlitePath('/shop', 'postgresql://db.internal/shop')
    ).toThrow(/local SQLite/);
  });
});
