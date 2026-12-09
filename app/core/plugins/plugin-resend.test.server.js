// Compatibility test: the published `@bermooda/plugin-resend` (a server-only
// plugin, pinned in devDependencies) runs on the Remix server the way a shop
// installs it. It runs in a child Node process with the loader hooks
// `npm start` uses (`scripts/node-loader/register.mjs`), not the test runner's:
// runtime discovery reads `app/plugins/resend/package.json` and imports
// `index.server.js` with `import()`; then the plugin is enabled the way the
// admin does it, enabled again from the persisted setting the way
// `whenReady()` does at startup, and its email provider is called.
//
// Server-only plugins need no change for theme and plugin contract v2
// (docs/superpowers/plans/2026-12-03-remix-v3-migration.md §4): no
// `bermooda.contract` field, no blocks and no routes.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { expect } from 'remix/assert';

const PLUGIN_ID = '@bermooda/plugin-resend';
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const PACKAGE_DIR = dirname(
  createRequire(join(REPO_ROOT, 'package.json')).resolve(
    `${PLUGIN_ID}/package.json`
  )
);

/**
 * Runs in the child process. Prints one JSON line with what it found.
 *
 * @param {string} appDir the shop `app/` directory the plugin is installed in
 */
function childScript(appDir) {
  return `
    const { listExtensions } = await import('#/core/extensions/discovery.server.js');
    const plugins = await import('#/core/plugins/index.server.js');
    const { __discoverPluginsFrom, registry } = await import('#/core/plugins/registry.server.js');
    const email = await import('#/libs/email/index.server.js');
    const id = ${JSON.stringify(PLUGIN_ID)};

    await __discoverPluginsFrom(
      listExtensions('plugins', { appDir: ${JSON.stringify(appDir)} })
    );
    const manifest = plugins.getRegisteredPlugin(id);

    // Admin → Plugins → enable (persists enabledPlugins, wires providers).
    await plugins.setPluginEnabledState(id, true);
    const enabled = {
      persisted: await plugins.getEnabledPluginIds(),
      hasProvider: email.hasProvider('resend'),
      activeProviderId: email.getActiveProviderId(),
    };

    // Startup: whenReady() enables the persisted plugins.
    registry.get(id).isEnabled = false;
    email.unregisterProvider('resend');
    await plugins.enablePersistedPlugins();
    const restarted = { activeProviderId: email.getActiveProviderId() };

    let sendError = null;
    try {
      await email.sendEmail({ from: 'shop@example.com', to: 'a@example.com', subject: 'Hi', html: '<p>Hi</p>' });
    } catch (err) {
      sendError = err.message;
    }

    await plugins.setPluginEnabledState(id, false);

    console.log(JSON.stringify({
      manifest: manifest && {
        id: manifest.id,
        slug: manifest.slug,
        contract: manifest.contract,
        providers: Object.keys(manifest.providers ?? {}),
        blocks: manifest.blocks ?? null,
      },
      adminRoute: plugins.resolvePluginAdminRoute('resend', ''),
      storefrontRoute: plugins.resolvePluginStorefrontRoute('resend', ''),
      enabled,
      restarted,
      sendError,
      disabled: {
        persisted: await plugins.getEnabledPluginIds(),
        hasProvider: email.hasProvider('resend'),
      },
    }));
    process.exit(0);
  `;
}

/**
 * A migrated database for the child: the test database when CI provides one
 * (Postgres, schema pushed), otherwise a fresh SQLite file.
 *
 * @param {string} tmp
 * @returns {string} DATABASE_URL
 */
function prepareDatabase(tmp) {
  if (process.env.DATABASE_PROVIDER === 'postgresql') {
    return /** @type {string} */ (process.env.DATABASE_URL);
  }
  const url = `file:${join(tmp, 'shop.db')}`;
  execFileSync(
    process.execPath,
    [
      join(REPO_ROOT, 'node_modules/prisma/build/index.js'),
      'migrate',
      'deploy',
    ],
    {
      cwd: REPO_ROOT,
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    }
  );
  return url;
}

describe('@bermooda/plugin-resend on the Remix server', () => {
  /** @type {string} */
  let tmp;
  /** @type {{ status: number | null, stdout: string, stderr: string }} */
  let result;

  before(() => {
    // A shop's `app/plugins/resend/`, outside node_modules like an installed
    // plugin (the loader resolves extensionless imports only in source), with
    // its dependencies (`resend`) reachable as nested node_modules.
    tmp = mkdtempSync(join(tmpdir(), 'bermooda-plugin-resend-'));
    const pluginDir = join(tmp, 'app', 'plugins', 'resend');
    mkdirSync(dirname(pluginDir), { recursive: true });
    cpSync(PACKAGE_DIR, pluginDir, { recursive: true });
    symlinkSync(
      join(REPO_ROOT, 'node_modules'),
      join(pluginDir, 'node_modules')
    );

    result = spawnSync(
      process.execPath,
      [
        '--import',
        './scripts/node-loader/register.mjs',
        '--input-type=module',
        '-e',
        childScript(join(tmp, 'app')),
      ],
      {
        cwd: REPO_ROOT,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          DATABASE_URL: prepareDatabase(tmp),
          QUEUE_DATABASE_PATH: join(tmp, 'queue.db'),
        },
      }
    );
  }, 120_000);

  after(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  });

  /** @returns {Record<string, any>} */
  function report() {
    expect(result.status, result.stderr).toBe(0);
    const line = result.stdout
      .trim()
      .split('\n')
      .findLast((text) => text.startsWith('{"manifest"'));
    expect(line, `${result.stdout}\n${result.stderr}`).toBeTruthy();
    return JSON.parse(/** @type {string} */ (line));
  }

  it('is discovered and registered as a server-only, contract 1 plugin', () => {
    const pkg = JSON.parse(
      readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf8')
    );
    expect(pkg.type).toBe('module');
    expect(pkg.bermooda.contract).toBeUndefined();

    const { manifest, adminRoute, storefrontRoute } = report();
    expect(manifest).toEqual({
      id: PLUGIN_ID,
      slug: 'resend',
      contract: 1,
      providers: ['resend'],
      blocks: null,
    });
    expect(adminRoute).toBeNull();
    expect(storefrontRoute).toBeNull();
  });

  it('becomes the email provider when enabled, also after a restart', () => {
    const { enabled, restarted } = report();
    expect(enabled).toEqual({
      persisted: [PLUGIN_ID],
      hasProvider: true,
      activeProviderId: 'resend',
    });
    expect(restarted).toEqual({ activeProviderId: 'resend' });
  });

  it('sends through its provider, which reads its encrypted API key setting', () => {
    expect(report().sendError).toMatch(/Resend is not configured/);
  });

  it('removes its provider when disabled', () => {
    expect(report().disabled).toEqual({ persisted: [], hasProvider: false });
  });
});
