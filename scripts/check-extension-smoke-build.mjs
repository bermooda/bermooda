#!/usr/bin/env node
/**
 * Assert that a production build serves an installed extension that brings
 * its own nested dependencies.
 *
 * Used by the CI build job's "Extension smoke build" step after it copies
 * `scripts/fixtures/extension-smoke/` into `app/themes/extension-smoke/` and
 * runs `npm run build` (whose `prebuild` installs the theme's nested deps).
 * Checks:
 *
 * - `build/server/index.js` keeps the modules it shares with server.js
 *   external (`#/core/…`) and carries no extension code or dependency:
 *   extensions run from source, in the one module graph.
 * - Under the Node loader server.js uses, the build imports cleanly (no
 *   `ERR_MODULE_NOT_FOUND`), server discovery registers the fixture theme,
 *   and the theme renders with its own nested `clsx@1`, not the shop
 *   root's `clsx@2`.
 * - The client build carries no theme code and no `semver`: themes render on
 *   the server, and engine checks are server-only.
 *
 * Usage:
 *   node scripts/check-extension-smoke-build.mjs
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const BUILD_DIR = join(REPO_ROOT, 'build');
const FIXTURE_DIR = join(__dirname, 'fixtures', 'extension-smoke');

const fixturePkg = JSON.parse(
  readFileSync(join(FIXTURE_DIR, 'package.json'), 'utf8')
);
const THEME_ID = fixturePkg.name;
const THEME_DIR = join(REPO_ROOT, 'app', 'themes', fixturePkg.bermooda.slug);
/** The fixture's deps plus `yocto-queue` (imported by `p-limit`). */
const THEME_DEPS = ['clsx', 'p-limit', 'yocto-queue'];

/** @type {string[]} */
const failures = [];

/**
 * @param {string} dep
 * @returns {RegExp}
 */
function importPattern(dep) {
  const escaped = dep.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:from\\s*|import\\s*\\(\\s*)["']${escaped}["']`);
}

function checkServerBundleSharesGraph() {
  const server = readFileSync(join(BUILD_DIR, 'server', 'index.js'), 'utf8');
  if (!/(?:from\s*|import\s*\(\s*)["']#\/core\//.test(server)) {
    failures.push(
      'build/server/index.js has no #/core/… import; app/core must stay external (vite.config.js sharedServerGraphPlugin)'
    );
  }
  if (server.includes('function registerBuiltins')) {
    failures.push(
      'build/server/index.js bundles app/core (registerBuiltins); bootstrap would run twice'
    );
  }
  for (const dep of ['p-limit', 'yocto-queue']) {
    if (importPattern(dep).test(server)) {
      failures.push(
        `build/server/index.js imports the extension-only dependency "${dep}"; extensions must load from source`
      );
    }
  }
}

function checkServerLoadsExtension() {
  const tmp = mkdtempSync(join(tmpdir(), 'bermooda-smoke-'));
  const script = `
    import { createRequire } from 'node:module';
    await import('./build/server/index.js');
    const { discoverThemes } = await import('#/core/themes/index.server');
    await discoverThemes();
    const theme = await import('./app/themes/${fixturePkg.bermooda.slug}/index.js');
    const require = createRequire(${JSON.stringify(join(THEME_DIR, 'index.js'))});
    console.log(JSON.stringify({
      smoke: theme.default.components.HomePage(),
      clsx: require('clsx/package.json').version,
    }));
    process.exit(0);
  `;
  try {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        './scripts/node-loader/register.mjs',
        '--input-type=module',
        '-e',
        script,
      ],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          // Not NODE_ENV=production: that requires a deployment's `baseUrl`
          // in bermooda.config.js, and nothing checked here depends on it.
          DATABASE_URL: process.env.DATABASE_URL ?? 'file:./sqlite.db',
          QUEUE_DATABASE_PATH: join(tmp, 'queue.db'),
          // Payments modules construct SDK clients at import time.
          STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ?? 'sk_test_smoke',
        },
      }
    );
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.status !== 0) {
      failures.push(
        `loading the build and the theme exited with ${result.status ?? result.signal}:\n${output.trim()}`
      );
      return;
    }
    if (output.includes('ERR_MODULE_NOT_FOUND')) {
      failures.push(`loading logged ERR_MODULE_NOT_FOUND:\n${output.trim()}`);
    }
    /** @type {Record<string, unknown>[]} */
    const entries = output.split('\n').flatMap((line) => {
      try {
        return [JSON.parse(line)];
      } catch {
        return [];
      }
    });
    if (
      !entries.some(
        (e) => e.msg === 'Theme registered' && e.themeId === THEME_ID
      )
    ) {
      failures.push(
        `server discovery did not register ${THEME_ID}:\n${output.trim()}`
      );
    }
    const report = entries.find((e) => 'smoke' in e);
    if (report?.smoke !== 'extension-smoke concurrency-1') {
      failures.push(`the theme did not render: ${JSON.stringify(report)}`);
    }
    if (report?.clsx !== fixturePkg.dependencies.clsx) {
      failures.push(
        `the theme resolved clsx ${report?.clsx}, not its own ${fixturePkg.dependencies.clsx}`
      );
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

function checkClientBuildHasNoThemeOrSemver() {
  const assetsDir = join(BUILD_DIR, 'client', 'assets');
  const chunks = readdirSync(assetsDir).filter((name) => name.endsWith('.js'));
  for (const name of chunks) {
    const code = readFileSync(join(assetsDir, name), 'utf8');
    if (code.includes('SEMVER_SPEC_VERSION')) {
      failures.push(
        `client chunk ${name} bundles semver (SEMVER_SPEC_VERSION); engine checks must stay server-only`
      );
    }
    if (code.includes('concurrency-')) {
      failures.push(
        `client chunk ${name} bundles the fixture theme; themes render on the server only`
      );
    }
  }
}

checkServerBundleSharesGraph();
checkServerLoadsExtension();
checkClientBuildHasNoThemeOrSemver();

if (failures.length > 0) {
  console.error('extension-smoke: FAILED');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `extension-smoke: ok (${THEME_ID} registered from source with its own ${THEME_DEPS.join(', ')}; app/core shared; client build has no theme code or semver)`
);
