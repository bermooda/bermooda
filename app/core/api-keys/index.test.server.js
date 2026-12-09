// app/core/api-keys/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { ApiKey } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { match, matching } from '#/test/helpers/expect.js';

const {
  API_KEY_SCOPES,
  createApiKey,
  getApiKey,
  listApiKeys,
  parseApiKeyListParams,
  parseCreateApiKeyFormData,
  parseCreateApiKeyInput,
  revokeApiKey,
  serializeApiKey,
  validateApiKey,
} = await import('./index.server.js');

beforeEach(resetDatabase);

/**
 * Create a key with these scopes; returns the raw key and its record.
 *
 * @param {string[]} [scopes]
 */
function createKey(scopes = ['admin']) {
  return createApiKey({ label: 'Test key', scopes });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeRecord(overrides = {}) {
  return {
    id: 'key-1',
    label: 'Test key',
    keyHash: 'fakehash',
    scopes: '["admin"]',
    lastUsedAt: null,
    expiresAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------

describe('parseCreateApiKeyInput', () => {
  it('normalizes label and scopes', () => {
    expect(
      parseCreateApiKeyInput({ label: '  My key  ', scopes: ['admin'] })
    ).toEqual({
      label: 'My key',
      scopes: ['admin'],
      expiresAt: null,
    });
  });

  it('defaults scopes to admin when omitted', () => {
    expect(parseCreateApiKeyInput({ label: 'Default scopes' })).toEqual({
      label: 'Default scopes',
      scopes: ['admin'],
      expiresAt: null,
    });
  });

  it('throws LABEL_REQUIRED when label is empty', () => {
    expect(() => parseCreateApiKeyInput({ label: '  ' })).toThrow(
      matching(match.objectContaining({ code: 'LABEL_REQUIRED' }))
    );
  });

  it('throws SCOPES_REQUIRED when scopes is empty', () => {
    expect(() => parseCreateApiKeyInput({ label: 'x', scopes: [] })).toThrow(
      matching(match.objectContaining({ code: 'SCOPES_REQUIRED' }))
    );
  });

  it('throws SCOPES_INVALID for unknown scopes', () => {
    expect(() =>
      parseCreateApiKeyInput({ label: 'x', scopes: ['billing'] })
    ).toThrow(matching(match.objectContaining({ code: 'SCOPES_INVALID' })));
  });

  it('parses expiresAt', () => {
    const expiresAt = new Date('2027-01-01T00:00:00Z');
    expect(parseCreateApiKeyInput({ label: 'x', expiresAt })).toEqual({
      label: 'x',
      scopes: ['admin'],
      expiresAt,
    });
  });
});

describe('parseCreateApiKeyFormData', () => {
  it('reads label and scopes from form data', () => {
    const formData = new FormData();
    formData.set('label', 'Integration');
    formData.append('scopes', 'admin');
    formData.append('scopes', 'storefront');

    expect(parseCreateApiKeyFormData(formData)).toEqual({
      label: 'Integration',
      scopes: ['admin', 'storefront'],
      expiresAt: null,
    });
  });
});

describe('parseApiKeyListParams', () => {
  it('defaults page and limit', () => {
    expect(parseApiKeyListParams()).toEqual({ page: 1, limit: 20 });
  });

  it('caps limit at MAX_API_KEY_LIST_RESULTS', () => {
    expect(parseApiKeyListParams({ limit: '500' })).toEqual({
      page: 1,
      limit: 100,
    });
  });
});

describe('serializeApiKey', () => {
  it('drops keyHash and parses scopes', () => {
    const serialized = serializeApiKey(makeRecord());
    expect(serialized.keyHash).toBeUndefined();
    expect(serialized.scopes).toEqual(['admin']);
    expect(serialized.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('createApiKey', () => {
  it('returns a raw key and a serialized record without keyHash', async () => {
    const { key, record } = await createKey(['admin']);

    expect(key).toMatch(/^berm_/);
    expect(key.length).toBeGreaterThan(10);
    expect(record.keyHash).toBeUndefined();
    expect(record.label).toBe('Test key');
    expect(record.scopes).toEqual(['admin']);
    const stored = await db.query.apiKey.findFirst({
      where: { id: record.id },
    });
    expect(stored?.keyHash).not.toBe(key);
  });

  it('throws LABEL_REQUIRED when label is empty', async () => {
    await expect(
      createApiKey({ label: '', scopes: ['admin'] })
    ).rejects.toMatchObject({
      code: 'LABEL_REQUIRED',
    });
    expect(await db.$count(ApiKey)).toBe(0);
  });

  it('throws SCOPES_REQUIRED when scopes is empty', async () => {
    await expect(
      createApiKey({ label: 'x', scopes: [] })
    ).rejects.toMatchObject({
      code: 'SCOPES_REQUIRED',
    });
    expect(await db.$count(ApiKey)).toBe(0);
  });
});

// ---------------------------------------------------------------------------

describe('validateApiKey', () => {
  it('returns the serialized record for a valid key and records its use', async () => {
    const { key, record } = await createKey(['admin']);

    const result = await validateApiKey(key, ['admin']);

    expect(result.id).toBe(record.id);
    expect(result.scopes).toEqual(['admin']);
    expect(result.keyHash).toBeUndefined();
    // lastUsedAt is written without blocking validation.
    let lastUsedAt = null;
    for (let i = 0; i < 50 && !lastUsedAt; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      lastUsedAt = (await getApiKey(record.id)).lastUsedAt;
    }
    expect(lastUsedAt).toBeTruthy();
  });

  it('throws KEY_REQUIRED when key is empty', async () => {
    await expect(validateApiKey('')).rejects.toMatchObject({
      code: 'KEY_REQUIRED',
      status: 401,
    });
  });

  it('throws KEY_INVALID for an unknown key', async () => {
    await expect(validateApiKey('berm_notreal')).rejects.toMatchObject({
      code: 'KEY_INVALID',
      status: 401,
    });
  });

  it('throws INSUFFICIENT_SCOPE when scope not satisfied', async () => {
    const { key } = await createKey(['storefront']);
    await expect(validateApiKey(key, ['admin'])).rejects.toMatchObject({
      code: 'INSUFFICIENT_SCOPE',
      status: 403,
    });
  });

  it('accepts granular scope when key has admin', async () => {
    const { key } = await createKey(['admin']);

    const result = await validateApiKey(key, ['products:write']);
    expect(result.scopes).toContain('admin');
  });

  it('accepts exact granular scope without admin', async () => {
    const { key } = await createKey(['products:write']);

    const result = await validateApiKey(key, ['products:write']);
    expect(result.scopes).toContain('products:write');
  });

  it('accepts when required scopes are a subset of key scopes', async () => {
    const { key } = await createKey(['admin', 'storefront']);

    const result = await validateApiKey(key, ['admin']);
    expect(result.scopes).toContain('admin');
  });

  it('throws KEY_EXPIRED for an expired key', async () => {
    const { key, record } = await createKey(['admin']);
    await db
      .update(ApiKey)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(ApiKey.id, record.id));

    await expect(validateApiKey(key)).rejects.toMatchObject({
      code: 'KEY_EXPIRED',
      status: 401,
    });
  });
});

// ---------------------------------------------------------------------------

describe('listApiKeys', () => {
  it('returns paginated keys, newest first, with scopes parsed and keyHash removed', async () => {
    const first = await createKey(['admin']);
    await db
      .update(ApiKey)
      .set({ createdAt: new Date('2026-01-01') })
      .where(eq(ApiKey.id, first.record.id));
    const second = await createKey(['storefront']);

    const result = await listApiKeys({ page: 1, limit: 1 });

    expect(result.total).toBe(2);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(1);
    expect(result.apiKeys.map((k) => k.id)).toEqual([second.record.id]);
    expect(result.apiKeys[0].keyHash).toBeUndefined();
    expect(result.apiKeys[0].scopes).toEqual(['storefront']);

    const next = await listApiKeys({ page: 2, limit: 1 });
    expect(next.apiKeys.map((k) => k.id)).toEqual([first.record.id]);
  });
});

// ---------------------------------------------------------------------------

describe('getApiKey', () => {
  it('returns a serialized key', async () => {
    const { record } = await createKey();
    const result = await getApiKey(record.id);
    expect(result.id).toBe(record.id);
    expect(result.keyHash).toBeUndefined();
  });

  it('throws NOT_FOUND when key is missing', async () => {
    await expect(getApiKey('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

// ---------------------------------------------------------------------------

describe('revokeApiKey', () => {
  it('deletes an existing key, which then no longer validates', async () => {
    const { key, record } = await createKey();

    await expect(revokeApiKey(record.id)).resolves.toEqual({ revoked: true });

    await expect(validateApiKey(key)).rejects.toMatchObject({
      code: 'KEY_INVALID',
    });
  });

  it('throws NOT_FOUND when key is missing', async () => {
    await expect(revokeApiKey('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
    });
  });
});

describe('API_KEY_SCOPES', () => {
  it('includes admin, storefront, and granular scopes', () => {
    expect(API_KEY_SCOPES).toContain('admin');
    expect(API_KEY_SCOPES).toContain('storefront');
    expect(API_KEY_SCOPES).toContain('products:write');
    expect(API_KEY_SCOPES).toContain('media:write');
  });
});
