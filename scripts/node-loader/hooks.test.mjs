import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { expect } from 'remix/assert';

import { fn } from '#/test/helpers/mock.js';
import {
  assertExtensionIsModule,
  isExtensionSourceUrl,
  load,
  probe,
  resolve,
  setAppDir,
} from './hooks.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');

/** @type {string} */
let dir;
/** @type {string} */
let appDir;

/**
 * @param {string} rel
 * @param {string} [content]
 */
function write(rel, content = 'export default 1;\n') {
  const file = join(dir, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
}

const url = (/** @type {string} */ rel) => pathToFileURL(join(dir, rel)).href;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bermooda-node-loader-'));
  appDir = join(dir, 'app');
  setAppDir(appDir);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  setAppDir(join(ROOT, 'app'));
});

describe('probe', () => {
  it('prefers the exact file, then extensions, then a directory index', () => {
    const exact = write('a/thing');
    expect(probe(exact)).toBe(exact);
    const jsx = write('a/view.jsx');
    expect(probe(join(dir, 'a/view'))).toBe(jsx);
    const index = write('a/folder/index.js');
    expect(probe(join(dir, 'a/folder'))).toBe(index);
    expect(probe(join(dir, 'a/missing'))).toBeNull();
  });

  it('tries .js before .jsx', () => {
    const js = write('b/mod.js');
    write('b/mod.jsx');
    expect(probe(join(dir, 'b/mod'))).toBe(js);
  });
});

describe('isExtensionSourceUrl', () => {
  it('matches theme and plugin sources only', () => {
    expect(isExtensionSourceUrl(url('app/themes/t/index.js'))).toBe(true);
    expect(isExtensionSourceUrl(url('app/plugins/p/a/b.jsx'))).toBe(true);
    expect(isExtensionSourceUrl(url('app/core/a.js'))).toBe(false);
    expect(isExtensionSourceUrl(url('server.js'))).toBe(false);
    expect(
      isExtensionSourceUrl(url('app/themes/t/node_modules/p/index.js'))
    ).toBe(false);
    expect(isExtensionSourceUrl(undefined)).toBe(false);
  });
});

describe('resolve', () => {
  const next = fn((specifier) => ({ url: `next:${specifier}` }));
  beforeEach(() => next.mockClear());

  it('maps #/ from extensions into app/ with extension probing', () => {
    const target = write('app/core/money.server.js');
    const result = resolve(
      '#/core/money.server',
      { parentURL: url('app/themes/t/index.js') },
      next
    );
    expect(result).toEqual({
      url: pathToFileURL(target).href,
      shortCircuit: true,
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('probes extensionless relative imports and directories of extensions', () => {
    const file = write('app/plugins/p/provider/index.server.js');
    const dirIndex = write('app/plugins/p/lib/index.js');
    const parentURL = url('app/plugins/p/index.server.js');
    expect(resolve('./provider/index.server', { parentURL }, next).url).toBe(
      pathToFileURL(file).href
    );
    expect(resolve('./lib', { parentURL }, next).url).toBe(
      pathToFileURL(dirIndex).href
    );
  });

  it('leaves the shop and node_modules to Node', () => {
    write('app/core/a.js');
    write('app/themes/t/node_modules/pkg/lib.js');
    resolve('#/core/a', { parentURL: url('server.js') }, next);
    resolve('./a', { parentURL: url('app/core/b.js') }, next);
    resolve(
      './lib',
      { parentURL: url('app/themes/t/node_modules/pkg/i.js') },
      next
    );
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('leaves existing files and bare specifiers of extensions to Node', () => {
    write('app/themes/t/x.js');
    const parentURL = url('app/themes/t/a.js');
    resolve('./x.js', { parentURL }, next);
    resolve('semver', { parentURL }, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('adds the JSON import attribute for extension importers only', () => {
    const json = write('app/themes/t/i18n/en.json', '{}');
    const fromTheme = resolve(
      './i18n/en.json',
      { parentURL: url('app/themes/t/a.js'), importAttributes: {} },
      () => ({ url: pathToFileURL(json).href })
    );
    expect(fromTheme.importAttributes).toEqual({ type: 'json' });

    const fromShop = resolve(
      './data.json',
      { parentURL: url('app/core/a.js'), importAttributes: {} },
      () => ({ url: url('app/core/data.json') })
    );
    expect(fromShop.importAttributes).toBeUndefined();
  });
});

describe('load', () => {
  it('returns byte sources of first-party modules as text', () => {
    const bytes = new TextEncoder().encode('export const a = "é";');
    const result = load(url('server.js'), {}, () => ({
      format: 'module',
      source: bytes,
    }));
    expect(result.source).toBe('export const a = "é";');
  });

  it('leaves node_modules sources alone', () => {
    const bytes = new TextEncoder().encode('x');
    const result = load(url('app/themes/t/node_modules/p/i.js'), {}, () => ({
      format: 'module',
      source: bytes,
    }));
    expect(result.source).toBe(bytes);
  });
});

describe('assertExtensionIsModule', () => {
  it('rejects theme and plugin sources whose package is not ESM', () => {
    write('app/themes/old/package.json', '{"name":"old"}');
    write('app/plugins/new/package.json', '{"name":"new","type":"module"}');
    expect(() =>
      assertExtensionIsModule('themes/old/components/a.jsx')
    ).toThrow('app/themes/old/package.json must set "type": "module"');
    expect(() =>
      assertExtensionIsModule('plugins/new/index.server.js')
    ).not.toThrow();
    expect(() =>
      assertExtensionIsModule('themes/old/i18n/en.json')
    ).not.toThrow();
    expect(() => assertExtensionIsModule('core/a.js')).not.toThrow();
  });

  it('stops load() before the module is parsed', () => {
    write('app/themes/legacy/package.json', '{}');
    const nextLoad = fn();
    expect(() => load(url('app/themes/legacy/index.js'), {}, nextLoad)).toThrow(
      '"type": "module"'
    );
    expect(nextLoad).not.toHaveBeenCalled();
  });
});

describe('register (end to end)', () => {
  it('lets Node import app/ source through package.json imports', () => {
    const script = `
      const engine = await import('#/core/extensions/engine.server.js');
      const emails = await import('#/emails/i18n.server.js');
      const routes = await import('#/core/plugins/routes/index.js');
      await import('#/core/themes/storefront-components/index.js');
      console.log(JSON.stringify({
        version: engine.getAppVersion(),
        emails: emails.loadEmailMessages('en')['orderConfirmation.subject'] === 'Your order confirmation',
        routes: routes.resolvePluginAdminRoute('x', ''),
      }));
    `;
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        './scripts/node-loader/register.mjs',
        '--input-type=module',
        '-e',
        script,
      ],
      { cwd: ROOT, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'test' } }
    );
    expect(result.stderr).not.toMatch(/Error/);
    const out = JSON.parse(result.stdout.trim().split('\n').at(-1) ?? '{}');
    expect(out.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(out.emails).toBe(true);
    expect(out.routes).toBeNull();
  });
});
