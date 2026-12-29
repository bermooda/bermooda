// POST /api/admin/v1/media through the whole router, with the real upload
// code on a storage client that records what it is given.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Media } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { imageBuffer } from '#/test/helpers/images.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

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
await mockModule('#/core/storage/client/index.server.js', {
  putObject: fn(),
  getObjectUrl: fn(),
  deleteObject: fn(async () => {}),
  isStorageConfigured: fn(() => true),
});

const { validateApiKey } = await import('#/core/api-keys/index.server.js');
const { putObject } = await import('#/core/storage/client/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

/**
 * @param {BlobPart} content
 * @param {string} name
 * @param {string} type
 */
async function upload(content, name, type) {
  const body = new FormData();
  body.set('file', new File([content], name, { type }));
  const response = await fetchApp('/api/admin/v1/media', {
    method: 'POST',
    headers: { Authorization: 'Bearer berm_test' },
    body,
  });
  return { status: response.status, body: await response.json() };
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
  validateApiKey.mockResolvedValue({ id: 'key-1', scopes: ['admin'] });
  putObject.mockImplementation(async (key) => `https://cdn.test/${key}`);
});

describe('POST /api/admin/v1/media', () => {
  it('stores an image as what it is', async () => {
    const png = await imageBuffer({ format: 'png' });
    const { status, body } = await upload(png, 'photo.jpg', 'image/jpeg');
    expect(status).toBe(201);
    expect(body.media).toMatchObject({
      mimeType: 'image/png',
      width: 32,
      height: 24,
    });
    expect(body.media.url).toMatch(/^https:\/\/cdn\.test\/media\/.+\.png$/);
  });

  it('refuses other files with a code', async () => {
    const jpeg = await imageBuffer();
    for (const [content, status, code] of [
      [
        '<svg xmlns="http://www.w3.org/2000/svg"/>',
        415,
        'UNSUPPORTED_FILE_TYPE',
      ],
      [jpeg.subarray(0, 60), 422, 'INVALID_IMAGE'],
      ['', 400, 'FILE_REQUIRED'],
    ]) {
      const answer = await upload(content, 'photo.jpg', 'image/jpeg');
      expect([answer.status, answer.body.code]).toEqual([status, code]);
    }
    expect(putObject).not.toHaveBeenCalled();
    expect(await db.$count(Media)).toBe(0);
  });

  it('answers 502 when the storage fails and 400 when there is none', async () => {
    for (const [error, status] of [
      [{ code: 'STORAGE_FAILED', status: 502 }, 502],
      [{ code: 'STORAGE_NOT_CONFIGURED' }, 400],
    ]) {
      putObject.mockRejectedValue(Object.assign(new Error('storage'), error));
      const answer = await upload(await imageBuffer(), 'a.jpg', 'image/jpeg');
      expect([answer.status, answer.body.code]).toEqual([status, error.code]);
    }
    expect(await db.$count(Media)).toBe(0);
  });
});
