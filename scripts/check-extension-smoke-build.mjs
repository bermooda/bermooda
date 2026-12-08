#!/usr/bin/env node
/**
 * Assert that a production build serves an installed extension that brings
 * its own nested dependencies.
 *
 * Used by the CI build job's "Extension smoke build" step after it copies
 * `scripts/fixtures/extension-smoke/` into `app/themes/extension-smoke/` and
 * runs `npm run build` (whose `prebuild` installs the theme's nested deps).
 * Checks, under the Node loader server.js uses:
 *
 * - Server discovery registers the fixture theme from source (no
 *   `ERR_MODULE_NOT_FOUND`), and the theme renders with its own nested
 *   `clsx@1`, not any other copy in the shop's node_modules.
 * - The asset server does not serve the theme's code: themes render on the
 *   server.
 *
 * Usage:
 *   node scripts/check-extension-smoke-build.mjs
 */

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '..');
const FIXTURE_DIR = join(__dirname, 'fixtures', 'extension-smoke');

const fixturePkg = JSON.parse(
  readFileSync(join(FIXTURE_DIR, 'package.json'), 'utf8')
);
const THEME_ID = fixturePkg.name;
const THEME_DIR = join(REPO_ROOT, 'app', 'themes', fixturePkg.bermooda.slug);
/** The fixture's deps plus `yocto-queue` (imported by `p-limit`). */
const THEME_DEPS = ['clsx', 'p-limit', 'yocto-queue'];
/** URLs the asset server must not serve: theme code outside `public/`. */
const ASSET_PROBES = [
  `/_assets/app/themes/${fixturePkg.bermooda.slug}/index.js`,
  `/_assets/app/themes/${fixturePkg.bermooda.slug}/package.json`,
];

/** @type {string[]} */
const failures = [];

function checkServerLoadsExtension() {
  const tmp = mkdtempSync(join(tmpdir(), 'bermooda-smoke-'));
  const script = `
    import { createRequire } from 'node:module';
    const { discoverThemes } = await import('#/core/themes/index.server.js');
    await discoverThemes();
    const theme = await import('./app/themes/${fixturePkg.bermooda.slug}/index.js');
    const require = createRequire(${JSON.stringify(join(THEME_DIR, 'index.js'))});
    const { assets } = await import('#/assets.server.js');
    const served = {};
    for (const path of ${JSON.stringify(ASSET_PROBES)}) {
      const response = await assets.fetch(new Request('http://shop.test' + path));
      served[path] = response?.status ?? null;
    }
    console.log(JSON.stringify({
      smoke: theme.default.components.HomePage(),
      clsx: require('clsx/package.json').version,
      served,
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
    for (const [path, status] of Object.entries(report?.served ?? {})) {
      if (status !== null && status !== 404) {
        failures.push(
          `the asset server answered ${path} with ${status}; theme code outside public/ is server-only`
        );
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

checkServerLoadsExtension();

if (failures.length > 0) {
  console.error('extension-smoke: FAILED');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log(
  `extension-smoke: ok (${THEME_ID} registered from source with its own ${THEME_DEPS.join(', ')}; the asset server serves no theme code)`
);
