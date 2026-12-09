// app/core/storage/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Media } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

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

function makeFile({
  name = 'photo.jpg',
  type = 'image/jpeg',
  content = 'data',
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
    const file = makeFile({ name: 'banner.png', type: 'image/png' });
    putObject.mockResolvedValue('https://cdn.example.com/media/banner.png');

    const result = await uploadMedia(file);

    expect(result.url).toBe('https://cdn.example.com/media/banner.png');
    expect(result.storageKey).toMatch(/^media\/\d+-[a-z0-9]+\.png$/);
    expect(result.mimeType).toBe('image/png');
    expect(result.width).toBeNull();
    expect(result.height).toBeNull();
    expect(result.variantsJson).toBeNull();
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
