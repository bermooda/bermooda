// app/core/storage/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearCache } from '#/utils/cache/index.server.js';
import { Media, ProductMedia, Setting } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { imageBuffer } from '#/test/helpers/images.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertProduct, insertRow } from '#/test/helpers/rows.js';

await mockModule('#/core/storage/client/index.server.js', {
  putObject: fn(),
  getObjectUrl: fn(),
  deleteObject: fn(),
  isStorageConfigured: fn(),
});

const {
  putObject,
  getObjectUrl,
  deleteObject,
  isStorageConfigured,
  uploadMedia,
  parseUploadFileInput,
  deleteStoredObjects,
  createMediaRecord,
  uploadAndCreateMedia,
  getMedia,
  deleteMedia,
  loadStorageStatus,
} = await import('#/core/storage/index.server.js');

const JPEG = await imageBuffer();
const PNG = await imageBuffer({ format: 'png' });
const LARGE_JPEG = await imageBuffer({ width: 1300, height: 100 });

function makeFile({
  name = 'photo.jpg',
  type = 'image/jpeg',
  content = JPEG,
} = {}) {
  return {
    name,
    type,
    arrayBuffer: fn().mockResolvedValue(Buffer.from(content)),
  };
}

describe('parseUploadFileInput', () => {
  it('throws when no file is provided', () => {
    expect(() => parseUploadFileInput(null)).toThrow(/No file provided/);
    expect(() => parseUploadFileInput('filename')).toThrow(/No file provided/);
    expect(() => parseUploadFileInput(new File([], ''))).toThrow(
      /No file provided/
    );
  });

  it('returns the file when valid', () => {
    const file = makeFile();
    expect(parseUploadFileInput(file)).toBe(file);
  });
});

describe('uploadMedia', () => {
  beforeEach(() => {
    clearAllMocks();
    putObject.mockResolvedValue('https://cdn.example.com/media/key.jpg');
  });

  it('calls putObject with a media/<timestamp>-<suffix>.<ext> key, buffer, and mimeType', async () => {
    const file = makeFile({ name: 'photo.jpg', type: 'image/jpeg' });
    await uploadMedia(file);

    expect(putObject).toHaveBeenCalledTimes(1);
    const [key, body, contentType] = putObject.mock.calls[0].arguments;
    expect(key).toMatch(/^media\/\d+-[a-z0-9]+\.jpg$/);
    expect(body).toBeInstanceOf(Buffer);
    expect(contentType).toBe('image/jpeg');
  });

  it('returns upload metadata', async () => {
    const file = makeFile({
      name: 'banner.png',
      type: 'image/png',
      content: PNG,
    });
    putObject.mockResolvedValue('https://cdn.example.com/media/banner.png');

    const result = await uploadMedia(file);

    expect(result.url).toBe('https://cdn.example.com/media/banner.png');
    expect(result.storageKey).toMatch(/^media\/\d+-[a-z0-9]+\.png$/);
    expect(result.mimeType).toBe('image/png');
    expect(result.width).toBe(32);
    expect(result.height).toBe(24);
    expect(result.variantsJson).toBeNull();
  });

  it('goes by the content, not the name and type the client sent', async () => {
    const result = await uploadMedia(
      makeFile({ name: 'page.html', type: 'text/html', content: PNG })
    );
    expect(result.storageKey).toMatch(/\.png$/);
    expect(putObject.mock.calls[0].arguments[2]).toBe('image/png');

    putObject.mockClear();
    await expect(
      uploadMedia(makeFile({ content: '<!doctype html><script></script>' }))
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE_TYPE', status: 415 });
    expect(putObject).not.toHaveBeenCalled();
  });

  it('uses keys nobody can guess', async () => {
    const { storageKey } = await uploadMedia(makeFile());
    expect(storageKey).toMatch(/^media\/\d+-[0-9a-f]{32}\.jpg$/);
  });

  it('stores responsive variants next to the original', async () => {
    putObject.mockImplementation(async (key) => `https://cdn.test/${key}`);
    const result = await uploadMedia(makeFile({ content: LARGE_JPEG }));

    const base = result.storageKey.replace(/\.jpg$/, '');
    expect(putObject.mock.calls.map((call) => call.arguments[0])).toEqual([
      `${base}.jpg`,
      `${base}-640w.webp`,
      `${base}-1280w.webp`,
    ]);
    expect(JSON.parse(result.variantsJson)['640']).toEqual({
      url: `https://cdn.test/${base}-640w.webp`,
      storageKey: `${base}-640w.webp`,
      width: 640,
      mimeType: 'image/webp',
    });
  });

  it('leaves nothing behind when one object fails', async () => {
    isStorageConfigured.mockReturnValue(true);
    deleteObject.mockResolvedValue(undefined);
    putObject.mockImplementation(async (key) => {
      if (key.endsWith('-1280w.webp')) {
        throw Object.assign(new Error('down'), { code: 'STORAGE_FAILED' });
      }
      return `https://cdn.test/${key}`;
    });

    await expect(
      uploadMedia(makeFile({ content: LARGE_JPEG }))
    ).rejects.toMatchObject({ code: 'STORAGE_FAILED' });
    expect(
      deleteObject.mock.calls.map((call) => call.arguments[0]).sort()
    ).toEqual(putObject.mock.calls.map((call) => call.arguments[0]).sort());
  });
});

describe('createMediaRecord', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('persists all upload fields including variantsJson', async () => {
    const variantsJson =
      '{"640":{"url":"https://cdn.example.com/key-640w.webp"}}';

    const result = await createMediaRecord({
      storageKey: 'media/key.jpg',
      url: 'https://cdn.example.com/media/key.jpg',
      mimeType: 'image/jpeg',
      width: 1200,
      height: 800,
      variantsJson,
    });

    const stored = await db.query.media.findFirst({
      where: { id: result.id },
    });
    expect(stored).toMatchObject({
      storageKey: 'media/key.jpg',
      url: 'https://cdn.example.com/media/key.jpg',
      mimeType: 'image/jpeg',
      width: 1200,
      height: 800,
      variantsJson,
    });
    expect((await getMedia(result.id)).id).toBe(result.id);
  });
});

describe('uploadAndCreateMedia', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    putObject.mockResolvedValue('https://cdn.example.com/media/key.jpg');
  });

  it('uploads and persists a media record', async () => {
    const result = await uploadAndCreateMedia(makeFile());
    expect(putObject).toHaveBeenCalledTimes(1);
    expect(await db.$count(Media)).toBe(1);
    expect(typeof result.id).toBe('string');
  });

  it('removes the objects when the row cannot be saved', async () => {
    isStorageConfigured.mockReturnValue(true);
    deleteObject.mockResolvedValue(undefined);
    // `Media.url` is required.
    putObject.mockResolvedValue(null);

    await expect(uploadAndCreateMedia(makeFile())).rejects.toThrow();
    expect(deleteObject).toHaveBeenCalledTimes(1);
    expect(deleteObject.mock.calls[0].arguments[0]).toBe(
      putObject.mock.calls[0].arguments[0]
    );
    expect(await db.$count(Media)).toBe(0);
  });
});

describe('getMedia', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('throws NOT_FOUND when media is missing', async () => {
    await expect(getMedia('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('deleteMedia', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
    clearCache();
    isStorageConfigured.mockReturnValue(true);
    deleteObject.mockResolvedValue(undefined);
  });

  it('deletes storage objects and the media row', async () => {
    const media = await insertRow(Media, {
      storageKey: 'media/key.jpg',
      url: 'https://cdn.example.com/media/key.jpg',
      mimeType: 'image/jpeg',
      variantsJson: JSON.stringify({
        '640': { storageKey: 'media/key-640w.webp' },
      }),
    });

    await deleteMedia(media.id);

    expect(deleteObject).toHaveBeenCalledWith('media/key.jpg');
    expect(deleteObject).toHaveBeenCalledWith('media/key-640w.webp');
    expect(await db.$count(Media)).toBe(0);
  });

  it('refuses while a product or the sharing image uses it', async () => {
    const insertMedia = (name) =>
      insertRow(Media, {
        storageKey: `media/${name}.jpg`,
        url: `https://cdn.example.com/media/${name}.jpg`,
        mimeType: 'image/jpeg',
      });
    const onProduct = await insertMedia('product');
    const product = await insertProduct();
    await insertRow(ProductMedia, {
      productId: product.id,
      mediaId: onProduct.id,
      position: 0,
    });
    const shared = await insertMedia('shared');
    await insertRow(Setting, {
      key: 'seo.ogImageUrl',
      value: JSON.stringify(shared.url),
    });

    for (const { id } of [onProduct, shared]) {
      await expect(deleteMedia(id)).rejects.toMatchObject({
        code: 'MEDIA_IN_USE',
      });
    }
    expect(deleteObject).not.toHaveBeenCalled();
    expect(await db.$count(Media)).toBe(2);
    expect(await db.$count(ProductMedia)).toBe(1);
  });

  it('throws NOT_FOUND when media is missing', async () => {
    await expect(deleteMedia('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('deleteStoredObjects', () => {
  beforeEach(() => {
    clearAllMocks();
    deleteObject.mockResolvedValue(undefined);
  });

  it('skips deletes when storage is not configured', async () => {
    isStorageConfigured.mockReturnValue(false);
    await deleteStoredObjects({ storageKey: 'media/key.jpg' });
    expect(deleteObject).not.toHaveBeenCalled();
  });
});

describe('loadStorageStatus', () => {
  it('returns configured flag from client helper', () => {
    isStorageConfigured.mockReturnValue(true);
    expect(loadStorageStatus()).toEqual({ configured: true });
  });
});

describe('re-exports from client.server', () => {
  it('re-exports putObject, getObjectUrl, deleteObject, and isStorageConfigured', () => {
    expect(typeof putObject).toBe('function');
    expect(typeof getObjectUrl).toBe('function');
    expect(typeof deleteObject).toBe('function');
    expect(typeof isStorageConfigured).toBe('function');
  });
});
