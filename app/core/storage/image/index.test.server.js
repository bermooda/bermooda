// app/core/storage/image/index.test.server.js

import { describe, it } from 'node:test';

import { expect } from 'remix/assert';
import sharp from 'sharp';

import {
  detectImageFormat,
  processImage,
} from '#/core/storage/image/index.server.js';

import { imageBuffer } from '#/test/helpers/images.js';

/** Four frames of 700×50 in one animation. */
function animation(format, exif) {
  const image = sharp(
    Buffer.from(
      Array.from(
        { length: 700 * 200 * 3 },
        (_, i) => Math.floor(i / (700 * 50 * 3)) * 60
      )
    ),
    { raw: { width: 700, height: 200, channels: 3, pageHeight: 50 } }
  );
  return (exif ? image.withExif({ IFD0: { Make: 'Phone' } }) : image)
    .toFormat(format)
    .toBuffer();
}

describe('processImage', () => {
  for (const [format, mimeType, ext] of [
    ['jpeg', 'image/jpeg', 'jpg'],
    ['png', 'image/png', 'png'],
    ['webp', 'image/webp', 'webp'],
    ['gif', 'image/gif', 'gif'],
    ['avif', 'image/avif', 'avif'],
  ]) {
    it(`accepts ${format} and keeps the bytes of a clean file`, async () => {
      const buffer = await imageBuffer({ format });
      const image = await processImage(buffer);
      expect(image).toMatchObject({ mimeType, ext, width: 32, height: 24 });
      expect(image.data).toBe(buffer);
      expect(image.variants).toEqual([]);
    });
  }

  it('refuses anything else', async () => {
    const tiff = await sharp(await imageBuffer())
      .tiff()
      .toBuffer();
    for (const content of [
      '',
      'plain text, long enough to have a header',
      '<!doctype html><html><body>hi</body></html>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
      '%PDF-1.7 and more of the document',
      '\0\0\0\x18ftypheic\0\0\0\0mif1heic....',
      tiff,
    ]) {
      await expect(processImage(Buffer.from(content))).rejects.toMatchObject({
        code: 'UNSUPPORTED_FILE_TYPE',
      });
    }
  });

  it('refuses an image that does not decode', async () => {
    const jpeg = await imageBuffer({ width: 400, height: 400 });
    for (const buffer of [
      jpeg.subarray(0, jpeg.length / 2),
      Buffer.concat([jpeg.subarray(0, 4), Buffer.from('<html>'.repeat(20))]),
    ]) {
      await expect(processImage(buffer)).rejects.toMatchObject({
        code: 'INVALID_IMAGE',
      });
    }
  });

  it('refuses an image with too many pixels', async () => {
    const buffer = await imageBuffer({
      format: 'png',
      width: 9000,
      height: 8000,
    });
    await expect(processImage(buffer)).rejects.toMatchObject({
      code: 'IMAGE_TOO_LARGE',
    });
  });

  for (const format of /** @type {const} */ (['jpeg', 'png', 'webp', 'avif'])) {
    it(`removes the metadata of a ${format}`, async () => {
      const buffer = await imageBuffer({ format, gps: true });
      expect((await sharp(buffer).metadata()).exif).toBeInstanceOf(Buffer);

      const { data } = await processImage(buffer);
      const metadata = await sharp(data).metadata();
      expect(metadata.exif).toBeUndefined();
      expect(detectImageFormat(data)).toBe(format);
      expect(metadata).toMatchObject({ width: 32, height: 24 });
    });
  }

  it('turns a rotated photo upright, variants included', async () => {
    const image = await processImage(
      await imageBuffer({ width: 2000, height: 1000, orientation: 6 })
    );
    expect(image).toMatchObject({ width: 1000, height: 2000 });
    const original = await sharp(image.data).metadata();
    expect([original.width, original.height]).toEqual([1000, 2000]);
    expect(original.orientation).toBeUndefined();
    expect(image.variants.map(({ width }) => width)).toEqual([640]);
    expect(await sharp(image.variants[0].data).metadata()).toMatchObject({
      format: 'webp',
      width: 640,
      height: 1280,
    });
  });

  it('makes the variants narrower than the image, or none', async () => {
    const buffer = await imageBuffer({ width: 1281, height: 100 });
    const { variants } = await processImage(buffer);
    expect(variants.map(({ width }) => width)).toEqual([640, 1280]);
    const full = await processImage(buffer, { variants: false });
    expect(full.variants).toEqual([]);
  });

  it('keeps an animation', async () => {
    const gif = await animation('gif', false);
    const fromGif = await processImage(gif);
    expect(fromGif.data).toBe(gif);
    expect(fromGif).toMatchObject({ width: 700, height: 50 });
    expect(fromGif.variants).toHaveLength(1);

    const { data } = await processImage(await animation('webp', true));
    const metadata = await sharp(data).metadata();
    expect(metadata.pages).toBe(4);
    expect(metadata.exif).toBeUndefined();
  });
});
