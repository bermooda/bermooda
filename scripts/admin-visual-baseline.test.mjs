import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

import { expect } from 'remix/assert';
import sharp from 'sharp';

import { diffPng, patternToRegExp } from './admin-visual-baseline.mjs';

describe('patternToRegExp', () => {
  it('matches one segment per param and anchors the path', () => {
    const re = patternToRegExp('/admin/products/:id');
    expect(re.test('/admin/products/abc')).toBe(true);
    expect(re.test('/admin/products/abc/merchandising')).toBe(false);
    expect(re.test('/admin/products')).toBe(false);
  });

  it('treats a trailing splat as one or more segments', () => {
    const re = patternToRegExp('/admin/plugins/:pluginId/*');
    expect(re.test('/admin/plugins/seo/settings/advanced')).toBe(true);
  });
});

describe('diffPng', () => {
  /** @type {string} */
  let dir;
  const solid = (file, background, width = 20, height = 10) =>
    sharp({ create: { width, height, channels: 4, background } })
      .png()
      .toFile(path.join(dir, file));

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'admin-visual-'));
    await solid('a.png', '#ffffff');
    await solid('near.png', '#fafafa');
    await solid('b.png', '#000000');
    await solid('tall.png', '#ffffff', 20, 20);
  });

  after(() => rm(dir, { recursive: true, force: true }));

  it('reports identical images as unchanged', async () => {
    const r = await diffPng(
      path.join(dir, 'a.png'),
      path.join(dir, 'a.png'),
      path.join(dir, 'd1.png')
    );
    expect(r).toMatchObject({ changed: 0, ratio: 0, sizeChanged: false });
  });

  it('tolerates antialiasing-level differences', async () => {
    const r = await diffPng(
      path.join(dir, 'a.png'),
      path.join(dir, 'near.png'),
      path.join(dir, 'd2.png')
    );
    expect(r.changed).toBe(0);
  });

  it('counts every changed pixel', async () => {
    const r = await diffPng(
      path.join(dir, 'a.png'),
      path.join(dir, 'b.png'),
      path.join(dir, 'd3.png')
    );
    expect(r).toMatchObject({ changed: 200, ratio: 1 });
  });

  it('counts pixels outside the overlap when the size changes', async () => {
    const r = await diffPng(
      path.join(dir, 'a.png'),
      path.join(dir, 'tall.png'),
      path.join(dir, 'd4.png')
    );
    expect(r).toMatchObject({ changed: 200, total: 400, sizeChanged: true });
  });
});
