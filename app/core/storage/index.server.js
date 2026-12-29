// app/core/storage/index.server.js
//
// Public-facing wrapper around the S3-compatible storage client.
// Re-exports the low-level primitives and adds uploadMedia() for
// handling Web API File objects from browser form uploads.

import { randomBytes } from 'node:crypto';

import { and, eq, notExists } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { Media, ProductMedia } from '#/libs/db/schema/index.server.js';
import {
  get as getSetting,
  SETTING_KEYS,
} from '#/core/settings/index.server.js';
import * as client from '#/core/storage/client/index.server.js';
import { uploadError } from '#/core/storage/errors.js';
import { processImage } from '#/core/storage/image/index.server.js';
import {
  collectStorageKeys,
  parseMediaVariants,
  serializeMediaRecord,
} from '#/core/storage/media/index.js';

export {
  collectStorageKeys,
  DEFAULT_MEDIA_WIDTH,
  parseMediaVariants,
  pickMediaRecord,
  resolveCatalogMediaUrl,
  resolveMediaUrl,
  RESPONSIVE_WIDTHS,
  serializeMediaRecord,
} from '#/core/storage/media/index.js';

export const putObject = client.putObject;
export const getObjectUrl = client.getObjectUrl;
export const deleteObject = client.deleteObject;
export const isStorageConfigured = client.isStorageConfigured;

/** Stored objects never change: a new upload gets a new key. */
const CACHE_CONTROL = 'public, max-age=31536000, immutable';

// ---------------------------------------------------------------------------
// Input parsing
// ---------------------------------------------------------------------------

/**
 * Validate a browser upload from FormData.
 *
 * @param {FormDataEntryValue|null} file
 */
export function parseUploadFileInput(file) {
  // A form with no file picked posts an empty one.
  if (!file || typeof file === 'string' || file.size === 0) {
    throw uploadError('FILE_REQUIRED');
  }
  return file;
}

// ---------------------------------------------------------------------------
// uploadMedia
// ---------------------------------------------------------------------------

/**
 * Check a Web API File object, upload it with its responsive variants, and
 * return its metadata. Accepts JPEG, PNG, WebP, GIF and AVIF by the file's
 * content (`processImage`); the client's file name and type are ignored.
 * Stores everything or nothing.
 *
 * @param {File} file - Web API File object from a browser upload.
 * @param {{ variants?: boolean }} [options] `variants: false` for an image that is only used in full size
 * @returns {Promise<{ url: string, storageKey: string, mimeType: string, width: number, height: number, variantsJson: string|null }>}
 */
export async function uploadMedia(file, options) {
  const validFile = parseUploadFileInput(file);
  const image = await processImage(
    Buffer.from(await validFile.arrayBuffer()),
    options
  );

  const baseKey = `media/${Date.now()}-${randomBytes(16).toString('hex')}`;
  const storageKey = `${baseKey}.${image.ext}`;
  const { mimeType, width, height } = image;
  const variants = image.variants.map((variant) => ({
    ...variant,
    storageKey: `${baseKey}-${variant.width}w.webp`,
    mimeType: 'image/webp',
  }));

  logger.info({ storageKey, mimeType }, 'uploadMedia: uploading file');

  const objects = [{ storageKey, mimeType, data: image.data }, ...variants];
  const results = await Promise.allSettled(
    objects.map((object) =>
      client.putObject(object.storageKey, object.data, object.mimeType, {
        cacheControl: CACHE_CONTROL,
      })
    )
  );
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) {
    // Also the ones that failed: a request that timed out may have been stored.
    await deleteObjects(objects.map((object) => object.storageKey));
    throw failed.reason;
  }
  const [url, ...variantUrls] = results.map((result) => result.value);

  return {
    url,
    storageKey,
    mimeType,
    width,
    height,
    variantsJson: variants.length
      ? JSON.stringify(
          Object.fromEntries(
            variants.map((variant, index) => [
              String(variant.width),
              {
                url: variantUrls[index],
                storageKey: variant.storageKey,
                width: variant.width,
                mimeType: variant.mimeType,
              },
            ])
          )
        )
      : null,
  };
}

// ---------------------------------------------------------------------------
// Media records
// ---------------------------------------------------------------------------

/** @param {string[]} keys */
async function deleteObjects(keys) {
  if (!isStorageConfigured()) return;

  await Promise.all(
    keys.map((key) =>
      client.deleteObject(key).catch((err) => {
        logger.warn(
          { err, key },
          'deleteStoredObjects: failed to delete object'
        );
      })
    )
  );
}

/**
 * Delete all storage objects referenced by a media record.
 *
 * @param {{ storageKey?: string|null, variantsJson?: string|null }} media
 */
export async function deleteStoredObjects(media) {
  await deleteObjects(collectStorageKeys(media));
}

/**
 * Persist an upload result as a Media row.
 *
 * @param {Awaited<ReturnType<typeof uploadMedia>>} uploadResult
 */
export async function createMediaRecord(uploadResult) {
  const [media] = await db
    .insert(Media)
    .values({
      storageKey: uploadResult.storageKey,
      url: uploadResult.url,
      mimeType: uploadResult.mimeType,
      width: uploadResult.width,
      height: uploadResult.height,
      variantsJson: uploadResult.variantsJson,
    })
    .returning();

  return serializeMediaRecord(media);
}

/**
 * Upload a file and persist the resulting Media row.
 *
 * @param {FormDataEntryValue|null} file
 */
export async function uploadAndCreateMedia(file) {
  const uploadResult = await uploadMedia(file);
  try {
    return await createMediaRecord(uploadResult);
  } catch (err) {
    await deleteStoredObjects(uploadResult);
    throw err;
  }
}

/**
 * Load a Media record by id.
 *
 * @param {string} mediaId
 */
export async function getMedia(mediaId) {
  const media = await db.query.media.findFirst({ where: { id: mediaId } });
  if (!media) {
    throw Object.assign(new Error('Media not found.'), { code: 'NOT_FOUND' });
  }
  return serializeMediaRecord(media);
}

/**
 * Delete a Media row and its storage objects. Refuses (`MEDIA_IN_USE`) while a
 * product or the shop's social sharing image uses it.
 *
 * @param {string} mediaId
 */
export async function deleteMedia(mediaId) {
  const media = await db.query.media.findFirst({ where: { id: mediaId } });
  if (!media) {
    throw Object.assign(new Error('Media not found.'), { code: 'NOT_FOUND' });
  }

  const urls = [
    media.url,
    ...Object.values(parseMediaVariants(media.variantsJson)).map(
      (variant) => variant?.url
    ),
  ];
  const sharingImage = await getSetting(SETTING_KEYS.SEO_OG_IMAGE_URL);

  // The row goes first, checked in the same statement: files without a row
  // are waste, a row without its files is a broken image.
  const deleted =
    sharingImage && urls.includes(sharingImage)
      ? []
      : await db
          .delete(Media)
          .where(
            and(
              eq(Media.id, mediaId),
              notExists(
                db
                  .select({ id: ProductMedia.id })
                  .from(ProductMedia)
                  .where(eq(ProductMedia.mediaId, mediaId))
              )
            )
          )
          .returning({ id: Media.id });
  if (deleted.length === 0) {
    throw Object.assign(new Error('Media is still in use.'), {
      code: 'MEDIA_IN_USE',
    });
  }
  await deleteStoredObjects(media);
}

/**
 * Return whether storage credentials are configured.
 */
export function loadStorageStatus() {
  return { configured: isStorageConfigured() };
}
