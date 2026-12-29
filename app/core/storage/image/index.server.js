// app/core/storage/image/index.server.js
//
// Reads an uploaded image: finds out what the file really is, checks that it
// decodes, removes private metadata and renders the responsive variants.
// Nothing here trusts the file name or type the client sent.

import sharp from 'sharp';

import { uploadError } from '#/core/storage/errors.js';
import { RESPONSIVE_WIDTHS } from '#/core/storage/media/index.js';

/**
 * Pixels an image may have (all frames together when an animation is
 * re-encoded): more than a 61-megapixel camera takes. A small file can
 * decode to a huge image.
 */
const MAX_PIXELS = 64_000_000;

/** The tallest image WebP can store. */
const WEBP_MAX_HEIGHT = 16_383;

/**
 * The accepted formats: the type and extension to store a file with, sharp's
 * name for the format, and how to encode it again.
 *
 * @type {Record<string, {
 *   mimeType: string,
 *   ext: string,
 *   sharpFormat: string,
 *   encode?: (image: import('sharp').Sharp) => import('sharp').Sharp,
 * }>}
 */
const FORMATS = {
  jpeg: {
    mimeType: 'image/jpeg',
    ext: 'jpg',
    sharpFormat: 'jpeg',
    encode: (image) => image.jpeg({ quality: 90 }),
  },
  png: {
    mimeType: 'image/png',
    ext: 'png',
    sharpFormat: 'png',
    encode: (image) => image.png(),
  },
  webp: {
    mimeType: 'image/webp',
    ext: 'webp',
    sharpFormat: 'webp',
    encode: (image) => image.webp({ quality: 90 }),
  },
  avif: {
    mimeType: 'image/avif',
    ext: 'avif',
    sharpFormat: 'heif',
    encode: (image) => image.avif({ quality: 65, effort: 2 }),
  },
  // GIF has no EXIF.
  gif: { mimeType: 'image/gif', ext: 'gif', sharpFormat: 'gif' },
};

/**
 * The format a file's first bytes say it has, or `null` for one that is not
 * accepted. Checked before sharp sees the file, so its other loaders (SVG,
 * TIFF, …) never run on an upload.
 *
 * @param {Buffer} buffer
 * @returns {keyof typeof FORMATS | null}
 */
export function detectImageFormat(buffer) {
  const ascii = (start, end) => buffer.toString('latin1', start, end);

  if (buffer.length < 12) return null;
  if (ascii(0, 3) === '\xff\xd8\xff') return 'jpeg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'png';
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return 'gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp') {
    // An ISO media file names its brands: the main one, a version, then the
    // compatible ones.
    const end = Math.min(buffer.readUInt32BE(0), buffer.length, 256);
    for (let offset = 8; offset + 4 <= end; offset += 4) {
      if (offset !== 12 && ascii(offset, offset + 4) === 'avif') return 'avif';
    }
  }
  return null;
}

/** @param {unknown} err */
function imageError(err) {
  return uploadError(
    /pixel limit/.test(String(/** @type {Error} */ (err)?.message))
      ? 'IMAGE_TOO_LARGE'
      : 'INVALID_IMAGE',
    err
  );
}

/**
 * Check an uploaded image and prepare what to store.
 *
 * An original with EXIF, XMP or IPTC metadata (camera, author, GPS position)
 * or a rotation flag is encoded again without them, upright and in sRGB;
 * others keep their bytes. Variants show the first frame of an animation.
 *
 * @param {Buffer} buffer
 * @param {{ variants?: boolean }} [options] `variants: false` for an image that is only used in full size
 * @returns {Promise<{
 *   data: Buffer,
 *   mimeType: string,
 *   ext: string,
 *   width: number,
 *   height: number,
 *   variants: Array<{ width: number, data: Buffer }>,
 * }>}
 */
export async function processImage(buffer, { variants = true } = {}) {
  const format = detectImageFormat(buffer);
  if (!format) throw uploadError('UNSUPPORTED_FILE_TYPE');
  const { mimeType, ext, sharpFormat, encode } = FORMATS[format];

  /** @type {import('sharp').SharpOptions} */
  const input = { limitInputPixels: MAX_PIXELS, failOn: 'error' };

  try {
    const metadata = await sharp(buffer, input).metadata();
    if (metadata.format !== sharpFormat) throw new Error('Format mismatch');

    // Decodes the whole image once, which proves it is intact, at the size of
    // the largest variant; the variants are made from that.
    const { data: pixels, info } = await sharp(buffer, input)
      .autoOrient()
      .resize({
        width: Math.max(...RESPONSIVE_WIDTHS),
        withoutEnlargement: true,
      })
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });

    const { width, height } = metadata.autoOrient;
    const widths =
      variants && info.height <= WEBP_MAX_HEIGHT
        ? RESPONSIVE_WIDTHS.filter((candidate) => candidate < width)
        : [];
    const raw = {
      width: info.width,
      height: info.height,
      channels: info.channels,
    };

    const hasMetadata =
      metadata.exif ||
      metadata.xmp ||
      metadata.iptc ||
      (metadata.orientation ?? 1) > 1;
    const animated = (metadata.pages ?? 1) > 1;

    return {
      data:
        encode && hasMetadata
          ? await encode(
              animated
                ? sharp(buffer, { ...input, animated })
                : sharp(buffer, input).autoOrient()
            ).toBuffer()
          : buffer,
      mimeType,
      ext,
      width,
      height,
      variants: await Promise.all(
        widths.map(async (variantWidth) => ({
          width: variantWidth,
          data: await sharp(pixels, { raw })
            .resize({ width: variantWidth })
            .webp({ quality: 82 })
            .toBuffer(),
        }))
      ),
    };
  } catch (err) {
    throw imageError(err);
  }
}
