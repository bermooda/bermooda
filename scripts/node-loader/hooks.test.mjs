import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  assertExtensionIsModule,
  load,
  probe,
  resolve,
  rewriteViteMeta,
  setAppDir,
} from './hooks.mjs';
import { importGlob } from './import-glob.mjs';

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

describe('resolve', () => {
  const next = vi.fn((specifier) => ({ url: `next:${specifier}` }));
  beforeEach(() => next.mockClear());

  it('maps #/ aliases into app/ with extension probing', async () => {
    const target = write('app/core/money.server.js');
    const result = await resolve(
      '#/core/money.server',
      { parentURL: url('server.js') },
      next
    );
    expect(result).toEqual({
      url: pathToFileURL(target).href,
      shortCircuit: true,
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('probes extensionless relative imports from source files', async () => {
    const target = write('app/core/index.js');
    const result = await resolve(
      './core',
      { parentURL: url('app/root.jsx') },
      next
    );
    expect(result.url).toBe(pathToFileURL(target).href);
  });

  it('leaves relative imports from node_modules to Node', async () => {
    write('node_modules/pkg/lib.js');
    await resolve(
      './lib',
      { parentURL: url('node_modules/pkg/index.js') },
      next
    );
    expect(next).toHaveBeenCalledWith('./lib', {
      parentURL: url('node_modules/pkg/index.js'),
    });
  });

  it('leaves existing files and bare specifiers to Node', async () => {
    write('app/x.js');
    await resolve('./x.js', { parentURL: url('app/a.js') }, next);
    await resolve('semver', { parentURL: url('app/a.js') }, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('adds the JSON import attribute for source importers only', async () => {
    const pkg = write('package.json', '{}');
    const fromSource = await resolve(
      '../package.json',
      { parentURL: url('app/a.js'), importAttributes: {} },
      () => ({ url: pathToFileURL(pkg).href })
    );
    expect(fromSource.importAttributes).toEqual({ type: 'json' });

    const fromPackage = await resolve(
      './data.json',
      { parentURL: url('node_modules/p/i.js'), importAttributes: {} },
      () => ({ url: url('node_modules/p/data.json') })
    );
    expect(fromPackage.importAttributes).toBeUndefined();
  });
});

describe('rewriteViteMeta', () => {
  it('replaces import.meta.env flags with literals', () => {
    const src =
      'a = import.meta.env.SSR; b = import.meta.env.DEV; c = import.meta.env.PROD;';
    expect(rewriteViteMeta(src, { production: true })).toBe(
      'a = true; b = false; c = true;'
    );
    expect(rewriteViteMeta(src, { production: false })).toBe(
      'a = true; b = true; c = false;'
    );
  });

  it('turns glob calls into awaited importGlob calls on the same lines', () => {
    const src =
      "// header\nconst m = import.meta.glob('./i18n/*.json', { eager: true });\n";
    const out = rewriteViteMeta(src, {
      production: true,
      importGlobUrl: 'file:///glob.mjs',
    });
    expect(out.split('\n')).toHaveLength(src.split('\n').length);
    expect(out).toBe(
      'import { importGlob as __importGlob } from "file:///glob.mjs";// header\n' +
        "const m = await __importGlob(import.meta.url, './i18n/*.json', { eager: true });\n"
    );
  });

  it('returns the source unchanged when nothing matches', () => {
    const src = '// mentions import.meta.glob in a comment only\n';
    expect(rewriteViteMeta(src, { production: true })).toBe(src);
  });
});

describe('load', () => {
  const nextLoad = (/** @type {string} */ source) =>
    vi.fn(() => ({ format: 'module', source }));

  it('rewrites modules inside app/', async () => {
    const result = await load(
      url('app/a.js'),
      {},
      nextLoad('x = import.meta.env.SSR;')
    );
    expect(result.source).toBe('x = true;');
  });

  it('returns byte sources of first-party modules as text', () => {
    const bytes = new TextEncoder().encode('export const a = "é";');
    const result = load(url('server.js'), {}, () => ({
      format: 'module',
      source: bytes,
    }));
    expect(result.source).toBe('export const a = "é";');
  });

  it('does not rewrite modules outside app/ or in node_modules', async () => {
    const src = 'x = import.meta.env.SSR;';
    for (const target of ['server.js', 'app/themes/t/node_modules/p/i.js']) {
      const result = await load(url(target), {}, nextLoad(src));
      expect(result.source).toBe(src);
    }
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
    const nextLoad = vi.fn();
    expect(() => load(url('app/themes/legacy/index.js'), {}, nextLoad)).toThrow(
      '"type": "module"'
    );
    expect(nextLoad).not.toHaveBeenCalled();
  });
});

describe('importGlob', () => {
  it('keys aliased patterns by /app/ path and imports eagerly', async () => {
    write('app/themes/b/index.js', 'export default "b";');
    write('app/themes/a/index.js', 'export default "a";');
    const modules = await importGlob(
      url('app/core/x.js'),
      '#/themes/*/index.js',
      { eager: true, import: 'default' },
      appDir
    );
    expect(modules).toEqual({
      '/app/themes/a/index.js': 'a',
      '/app/themes/b/index.js': 'b',
    });
  });

  it('keys relative patterns by ./ path, returns loaders when lazy, reads JSON', async () => {
    write('app/core/i18n/en.json', '{"hi":"Hello"}');
    const modules = await importGlob(
      url('app/core/index.js'),
      './i18n/*.json',
      {},
      appDir
    );
    expect(Object.keys(modules)).toEqual(['./i18n/en.json']);
    const loadEn = /** @type {() => Promise<any>} */ (
      modules['./i18n/en.json']
    );
    expect((await loadEn()).default).toEqual({ hi: 'Hello' });
  });
});

describe('register (end to end)', () => {
  it('lets Node import app/ source that relies on Vite features', () => {
    const script = `
      const engine = await import('#/core/extensions/engine.server');
      const emails = await import('#/emails/i18n.server');
      console.log(JSON.stringify({
        version: engine.getAppVersion(),
        emails: Object.keys(emails).length > 0,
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
  });
});
