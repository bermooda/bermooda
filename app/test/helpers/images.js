// app/test/helpers/images.js
// Image files for upload tests.

import sharp from 'sharp';

/**
 * An encoded image of one colour.
 *
 * @param {{
 *   format?: 'jpeg' | 'png' | 'webp' | 'avif' | 'gif',
 *   width?: number,
 *   height?: number,
 *   orientation?: number,
 *   gps?: boolean,
 * }} [options] `gps`: with the EXIF a phone writes, a position included
 * @returns {Promise<Buffer>}
 */
export function imageBuffer({
  format = 'jpeg',
  width = 32,
  height = 24,
  orientation,
  gps = false,
} = {}) {
  let image = sharp({
    create: { width, height, channels: 3, background: '#c0392b' },
  });
  if (gps) {
    image = image.withExif({
      IFD0: { Make: 'Phone' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' },
    });
  }
  if (orientation) image = image.withMetadata({ orientation });
  return image.toFormat(format).toBuffer();
}
