#!/usr/bin/env node
/**
 * Contributor install helper.
 *
 * Copies the default theme from a sibling checkout directory into
 * app/themes/. Falls back to `npm pack` + tarball extract when the sibling
 * directory is absent (newest published version whose `bermooda.engine`
 * accepts this shop's version), placing package contents directly at
 * `app/themes/<slug>/` (same layout as the sibling copy — not nested under
 * `node_modules/<packageId>/`).
 *
 * Does not install plugins — add those with `bermooda plugin add` when needed.
 *
 * Sibling copies exclude `node_modules` (so contributor checkouts stay lean);
 * after copy (or pack+extract), this script runs `install-extension-deps` so
 * the theme's own package.json dependencies are installed into that folder's
 * `node_modules` for Vite resolution/bundling. The bermooda CLI performs the
 * same per-extension `npm install` on `theme add` / `plugin add`.
 *
 * Sibling layout (relative to bermooda repo root):
 *   ../theme-default → app/themes/default/   (always; npm fallback)
 *
 * After copying, optionally calls cli-set-extensions.mjs to activate the
 * default theme when DATABASE_URL is available.
 *
 * Usage:
 *   node scripts/install-default-extensions.mjs
 *   npm run extensions:install
 *   (also invoked by `npm run setup`)
 */

import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import semver from 'semver';

import { installAllExtensionDeps } from './install-extension-deps.mjs';
import { syncExtensionTwSources } from './sync-extension-tw-sources.mjs';

// Load .env when present; variables already set win (as with dotenv).
try {
  process.loadEnvFile();
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const APP_DIR = join(REPO_ROOT, 'app');

/** @typedef {{ siblingDir: string, destDir: string, packageId: string }} ExtensionSpec */

/** @type {ExtensionSpec[]} */
const DEFAULT_THEME = [
  {
    siblingDir: join(REPO_ROOT, '..', 'theme-default'),
    destDir: join(APP_DIR, 'themes', 'default'),
    packageId: '@bermooda/theme-default',
  },
];

/**
 * Copy a sibling directory to the destination, excluding node_modules and
 * common VCS/tooling artifacts.
 *
 * @param {string} src
 * @param {string} dest
 */
function copyExtension(src, dest) {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, {
    recursive: true,
    force: true,
    filter: (srcPath) => {
      const base = srcPath.split('/').pop() ?? '';
      return (
        base !== 'node_modules' &&
        base !== '.git' &&
        base !== '.DS_Store' &&
        !base.endsWith('.log')
      );
    },
  });
}

/**
 * Attempt to install an extension from its sibling checkout.
 * Returns true when successful, false when the sibling directory is absent.
 *
 * @param {ExtensionSpec} spec
 * @returns {boolean}
 */
function installFromSibling(spec) {
  if (!existsSync(spec.siblingDir)) {
    return false;
  }
  console.log(`extensions:install  ${spec.packageId}  ← ${spec.siblingDir}`);
  copyExtension(spec.siblingDir, spec.destDir);
  return true;
}

/**
 * Shop version from the root package.json. Read as JSON here because plain
 * Node can't load `engine.server.js` (it imports JSON without attributes).
 *
 * @returns {string}
 */
function readShopVersion() {
  const { version } = JSON.parse(
    readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')
  );
  if (!semver.valid(version)) {
    throw new Error(
      'bermooda root package.json must declare a valid semver "version"'
    );
  }
  return version;
}

/**
 * Newest stable published version whose `bermooda.engine` range accepts the
 * shop version (same check as server discovery). Walks versions newest first
 * and stops at the first match, so it usually costs one `engineFor` call.
 *
 * @param {{ versions: string[], shopVersion: string, engineFor: (version: string) => unknown }} options
 * @returns {string | null}
 */
export function findNewestCompatibleVersion({
  versions,
  shopVersion,
  engineFor,
}) {
  const stable = versions.filter(
    (version) => semver.valid(version) && !semver.prerelease(version)
  );
  for (const version of semver.rsort(stable)) {
    // npm 12's `npm view <field> --json` answers with a one-item array
    const [engine] = [engineFor(version)].flat();
    if (
      typeof engine === 'string' &&
      semver.validRange(engine) &&
      semver.satisfies(shopVersion, engine)
    ) {
      return version;
    }
  }
  return null;
}

/**
 * `npm view <args> --json`, parsed; `undefined` when the field is absent.
 *
 * @param {string[]} args
 * @returns {unknown}
 */
function npmViewJson(args) {
  const out = execFileSync('npm', ['view', ...args, '--json'], {
    encoding: 'utf8',
    cwd: REPO_ROOT,
  }).trim();
  return out ? JSON.parse(out) : undefined;
}

/**
 * Fallback when the sibling checkout is absent: `npm pack` the newest
 * published version compatible with this shop's `bermooda.engine`, extract
 * the tarball, and copy contents into `spec.destDir` so `index.js` /
 * `package.json` land at the slug root (same layout as
 * {@link copyExtension}). Packing plain `latest` could fetch a theme that
 * server discovery then skips as incompatible, leaving no storefront theme.
 *
 * @param {ExtensionSpec} spec
 */
function installFromNpm(spec) {
  const tmp = mkdtempSync(join(tmpdir(), 'bermooda-ext-'));
  try {
    const shopVersion = readShopVersion();
    const versions = npmViewJson([spec.packageId, 'versions']) ?? [];
    const version = findNewestCompatibleVersion({
      versions: Array.isArray(versions) ? versions : [versions],
      shopVersion,
      engineFor: (v) =>
        npmViewJson([`${spec.packageId}@${v}`, 'bermooda.engine']),
    });
    if (!version) {
      throw new Error(
        `No published ${spec.packageId} version supports bermooda ${shopVersion} (bermooda.engine).`
      );
    }
    console.log(
      `extensions:install  ${spec.packageId}@${version}  ← npm pack (sibling not found)`
    );
    // The repo's `.npmrc` sets `allow-remote=root`, under which `npm pack` of
    // npm 11 refuses registry packages too (EALLOWREMOTE). It downloads this
    // one package and no dependencies, so allow it here.
    const packed = execFileSync(
      'npm',
      [
        'pack',
        `${spec.packageId}@${version}`,
        '--allow-remote=all',
        '--pack-destination',
        tmp,
      ],
      {
        encoding: 'utf8',
        cwd: REPO_ROOT,
      }
    )
      .trim()
      .split('\n')
      .pop();
    const tarball = join(tmp, packed);
    mkdirSync(spec.destDir, { recursive: true });
    execFileSync('tar', ['-xzf', tarball, '-C', tmp], { stdio: 'inherit' });
    // npm pack extracts to package/
    const extracted = join(tmp, 'package');
    if (
      !existsSync(join(extracted, 'index.js')) &&
      !existsSync(join(extracted, 'package.json'))
    ) {
      throw new Error(`Unexpected pack layout for ${spec.packageId}`);
    }
    copyExtension(extracted, spec.destDir);
  } catch (err) {
    console.error(
      `extensions:install  FAILED to install ${spec.packageId} via npm pack: ` +
        `${err instanceof Error ? err.message : String(err)} ` +
        `Clone the sibling repo at ${spec.siblingDir} or publish a compatible version first.`
    );
    process.exit(1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

async function setExtensionsInDb() {
  if (!process.env.DATABASE_URL) {
    console.log(
      'extensions:install  DATABASE_URL not set — skipping settings update.'
    );
    return;
  }
  const setScript = join(REPO_ROOT, 'scripts', 'cli-set-extensions.mjs');
  try {
    execFileSync(process.execPath, ['--experimental-strip-types', setScript], {
      stdio: 'inherit',
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        BERMOODA_ACTIVE_THEME: '@bermooda/theme-default',
      },
    });
  } catch {
    console.warn(
      'extensions:install  Could not update settings (DB may not be set up yet). Run `npm run setup` first.'
    );
  }
}

async function main() {
  console.log('extensions:install  Installing default theme…');

  for (const spec of DEFAULT_THEME) {
    const installed = installFromSibling(spec);
    if (!installed) {
      installFromNpm(spec);
    }
  }

  console.log('extensions:install  Default theme copied to app/themes.');
  console.log('extensions:install  Installing theme npm dependencies…');
  installAllExtensionDeps(APP_DIR, { omitDev: false });
  syncExtensionTwSources({ log: console.log });
  await setExtensionsInDb();
  console.log('extensions:install  Done.');
}

const isDirectRun =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error('extensions:install failed:', err.message);
    process.exit(1);
  });
}
