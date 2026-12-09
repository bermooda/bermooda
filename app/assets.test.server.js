import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { listExtensionBrowserPackages } from '#/assets.server.js';

/**
 * @param {string} dir
 * @param {Record<string, unknown>} pkg
 */
function writePackage(dir, pkg) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg));
}

describe('listExtensionBrowserPackages', () => {
  let root;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'bermooda-assets-'));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /**
   * @param {string} folder
   * @param {string[]} browserPackages
   */
  function theme(folder, browserPackages) {
    const dir = join(root, 'app', 'themes', folder);
    const pkg = {
      name: `@test/theme-${folder}`,
      bermooda: { browserPackages },
    };
    writePackage(dir, pkg);
    return { kind: 'themes', folder, dir, pkg };
  }

  it("allows an extension's own copy of a package and its dependencies by folder", () => {
    const shop = theme('shop', ['pay-js']);
    const payDir = join(shop.dir, 'node_modules', 'pay-js');
    writePackage(payDir, { name: 'pay-js', dependencies: { 'tiny-dep': '1' } });
    const depDir = join(shop.dir, 'node_modules', 'tiny-dep');
    writePackage(depDir, { name: 'tiny-dep' });

    expect(listExtensionBrowserPackages([shop], root)).toEqual({
      packages: [],
      directories: [payDir, depDir],
    });
  });

  it("allows a package from the shop's node_modules by name", () => {
    const shop = theme('shop', ['pay-js']);
    writePackage(join(root, 'node_modules', 'pay-js'), { name: 'pay-js' });

    expect(listExtensionBrowserPackages([shop], root)).toEqual({
      packages: ['pay-js'],
      directories: [],
    });
  });

  it('leaves out declared packages that are not installed, and invalid entries', () => {
    const shop = theme('shop', ['missing-js', '', 42]);
    const plain = { kind: 'plugins', folder: 'plain', dir: root, pkg: {} };

    expect(listExtensionBrowserPackages([shop, plain], root)).toEqual({
      packages: [],
      directories: [],
    });
  });
});
