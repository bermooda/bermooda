// Request body limits (`requestBodyLimit` in app/router.js), through the
// whole router.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule(
  '#/core/settings/index.server.js',
  { getEnabledLocales: fn(async () => ['en']) },
  { actual: true }
);
await mockModule(
  '#/core/api-keys/index.server.js',
  { validateApiKey: fn() },
  { actual: true }
);
await mockModule(
  '#/core/audit/index.server.js',
  { recordApiKeyAudit: fn() },
  { actual: true }
);
await mockModule(
  '#/core/storage/index.server.js',
  { uploadAndCreateMedia: fn() },
  { actual: true }
);

const { validateApiKey } = await import('#/core/api-keys/index.server.js');
const { uploadAndCreateMedia } = await import('#/core/storage/index.server.js');
const { MAX_BODY_SIZE, MAX_UPLOAD_SIZE } = await import('#/router.js');
const { fetchApp } = await import('#/test/helpers/router.js');

const AUTH = { Authorization: 'Bearer berm_test' };

/**
 * An `application/x-www-form-urlencoded` body of exactly `size` bytes.
 *
 * @param {number} size
 */
function formBody(size) {
  return `locale=en&returnTo=/&pad=${'x'.repeat(size - 25)}`;
}

/** @param {Response} response */
async function expectTooLarge(response) {
  expect(response.status).toBe(413);
  expect(response.headers.get('Connection')).toBe('close');
  expect(await response.text()).toBe('Content Too Large');
}

beforeEach(() => {
  clearAllMocks();
  validateApiKey.mockResolvedValue({ id: 'key-1', scopes: ['admin'] });
  uploadAndCreateMedia.mockImplementation(async (file) => ({
    id: 'media-1',
    size: file.size,
  }));
});

describe('request body limits', () => {
  it('rejects a declared Content-Length over 1 MiB before any handler runs', async () => {
    for (const path of [
      '/cart',
      '/checkout',
      '/account/profile',
      '/account/login',
      '/api/set-locale',
      '/api/admin/v1/media/m1',
      '/no/where',
    ]) {
      const response = await fetchApp(path, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': String(MAX_BODY_SIZE + 1),
        },
        body: 'quantity=1',
      });
      await expectTooLarge(response);
    }
  });

  it('counts the bytes of a body sent without Content-Length', async () => {
    const atLimit = await fetchApp('/api/set-locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody(MAX_BODY_SIZE),
    });
    expect(atLimit.status).toBe(302);

    const over = await fetchApp('/api/set-locale', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody(MAX_BODY_SIZE + 1),
    });
    await expectTooLarge(over);
  });

  it('answers 413 even when the handler catches the failed read', async () => {
    // The admin API's JSON parser turns any read error into a 400.
    const response = await fetchApp('/api/admin/v1/subscriptions/plans', {
      headers: AUTH,
      json: { name: 'x'.repeat(MAX_BODY_SIZE) },
    });
    await expectTooLarge(response);
  });

  it('lets upload routes take up to 20 MiB', async () => {
    const body = new FormData();
    body.set('file', new File([new Uint8Array(2 * MAX_BODY_SIZE)], 'a.png'));
    const response = await fetchApp('/api/admin/v1/media', {
      method: 'POST',
      headers: AUTH,
      body,
    });
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      media: { id: 'media-1', size: 2 * MAX_BODY_SIZE },
    });

    // The larger limit is for the upload route's method and URL only.
    const declared = { 'Content-Length': String(2 * MAX_BODY_SIZE) };
    const other = await fetchApp('/api/admin/v1/media/m1', {
      method: 'PATCH',
      headers: { ...AUTH, ...declared },
      body: '{}',
    });
    await expectTooLarge(other);
  });

  it('rejects uploads over 20 MiB', async () => {
    const declared = await fetchApp('/api/admin/v1/media', {
      method: 'POST',
      headers: { ...AUTH, 'Content-Length': String(MAX_UPLOAD_SIZE + 1) },
      body: 'x',
    });
    await expectTooLarge(declared);

    const body = new FormData();
    body.set('file', new File([new Uint8Array(MAX_UPLOAD_SIZE)], 'a.png'));
    const streamed = await fetchApp('/api/admin/v1/media', {
      method: 'POST',
      headers: AUTH,
      body,
    });
    await expectTooLarge(streamed);
    expect(uploadAndCreateMedia).not.toHaveBeenCalled();
  });

  it('leaves requests without a body alone', async () => {
    const response = await fetchApp('/api/set-locale', {
      headers: { 'Content-Length': String(MAX_BODY_SIZE + 1) },
    });
    expect(response.status).toBe(302);
  });
});
