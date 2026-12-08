// app/core/plugins/registry.server.js
// In-memory plugin registry, define* helpers, discovery, and route resolution.

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import logger from '#/utils/logger.server.js';
import { listExtensions } from '#/core/extensions/discovery.server.js';
import {
  checkExtensionEngine,
  getAppVersion,
} from '#/core/extensions/engine.server.js';
import {
  SLUG_PATTERN,
  assertSlugMatchesFolder,
  mergeExtensionPackage,
  parseExtensionContract,
} from '#/core/extensions/package-meta.js';
import {
  definePlugin,
  defineHooks,
  defineProvider,
  defineProviders,
} from '#/core/plugins/define.server.js';
import { REQUIRED_MANIFEST_FIELDS } from '#/core/plugins/manifest.js';
import {
  __resetPluginRoutes,
  mergePluginRoutes,
  registerPluginRoutes,
  resolvePluginAdminRoute,
  resolvePluginStorefrontRoute,
} from '#/core/plugins/routes/index.js';

export { definePlugin, defineHooks, defineProvider, defineProviders };
export { resolvePluginAdminRoute, resolvePluginStorefrontRoute };

/**
 * @typedef {Object} PluginManifest
 * @property {string} id
 * @property {string} title
 * @property {string} version
 * @property {string} slug
 * @property {string} [description]
 * @property {Object} [hooks]
 * @property {Object} [providers]
 * @property {Object} [blocks]
 */

/**
 * @typedef {{ type: string, id: string, previousDefaultId?: string | null }} WiredProvider
 */

/** @type {Map<string, { manifest: PluginManifest, handlers: Map<string, Function>, providers: WiredProvider[], isEnabled: boolean }>} */
export const registry = new Map();
/** @type {Map<string, string>} */
export const slugIndex = new Map();

// ---------------------------------------------------------------------------
// Registry helpers
// ---------------------------------------------------------------------------

/**
 * Returns all registered plugin manifests.
 *
 * @returns {PluginManifest[]}
 */
export function listRegisteredPlugins() {
  return Array.from(registry.values()).map((entry) => entry.manifest);
}

/**
 * Returns a registered plugin manifest by id, or null.
 *
 * @param {string} pluginId
 * @returns {PluginManifest|null}
 */
export function getRegisteredPlugin(pluginId) {
  return registry.get(pluginId)?.manifest ?? null;
}

/**
 * Returns a registered plugin manifest by slug, or null.
 *
 * @param {string} slug
 * @returns {PluginManifest|null}
 */
export function getRegisteredPluginBySlug(slug) {
  const pluginId = slugIndex.get(slug);
  return pluginId ? (registry.get(pluginId)?.manifest ?? null) : null;
}

/**
 * Validates a fully merged plugin manifest and returns it.
 *
 * @param {PluginManifest} manifest
 * @returns {PluginManifest}
 */
export function validateRegisteredPlugin(manifest) {
  definePlugin(/** @type {Record<string, unknown>} */ (manifest));
  const manifestRecord = /** @type {Record<string, unknown>} */ (manifest);

  for (const field of REQUIRED_MANIFEST_FIELDS) {
    const value = manifestRecord[field];
    if (!value || typeof value !== 'string' || value.trim() === '') {
      throw new Error(`Plugin manifest missing required field: "${field}"`);
    }
  }

  if (!SLUG_PATTERN.test(manifest.slug)) {
    throw new Error(`Plugin manifest has invalid slug "${manifest.slug}"`);
  }

  return manifest;
}

/**
 * Register a plugin manifest into the in-memory registry.
 * The manifest must include merged package identity metadata.
 *
 * @param {PluginManifest} manifest
 * @returns {void}
 */
export function register(manifest) {
  const validated = validateRegisteredPlugin(manifest);
  registry.set(validated.id, {
    manifest: validated,
    handlers: new Map(),
    providers: [],
    isEnabled: false,
  });
  slugIndex.set(validated.slug, validated.id);
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

/** The route surfaces of a plugin and their modules, relative to its folder. */
const ROUTE_MODULES = /** @type {const} */ ([
  ['admin', 'admin/routes/index.server.js', 'admin/routes.client.js'],
  [
    'storefront',
    'storefront/routes/index.server.js',
    'storefront/routes.client.js',
  ],
]);

/** The extension contract plugins with UI must declare (`remix/component`). */
export const PLUGIN_UI_CONTRACT = 2;

/**
 * Files and folders that make a plugin one "with UI", relative to its folder.
 * Blocks are declared in the manifest, so a plugin may keep them elsewhere:
 * `manifest.blocks` is checked again after import.
 */
const UI_PATHS = [
  'blocks',
  ...ROUTE_MODULES.flatMap(([, serverFile, clientFile]) => [
    serverFile,
    clientFile,
  ]),
];

/**
 * @param {string} dir - the plugin folder
 * @returns {boolean} whether the folder has route modules or `blocks/`
 */
function hasUiFiles(dir) {
  return UI_PATHS.some((path) => existsSync(join(dir, path)));
}

/**
 * @param {string} folder
 * @param {Record<string, any>} pkg
 * @param {number} contract
 */
function logReactPluginSkipped(folder, pkg, contract) {
  logger.error(
    {
      folder,
      reason: `Plugin "${pkg?.bermooda?.slug ?? folder}" has UI built for extension contract ${contract} (React); this shop renders contract ${PLUGIN_UI_CONTRACT} (remix/component) plugin UI`,
    },
    'Skipping incompatible plugin'
  );
}

/**
 * @param {Record<string, any>} manifest
 * @returns {boolean} whether the manifest declares slot blocks
 */
function hasBlocks(manifest) {
  const blocks = manifest?.blocks;
  if (!blocks || typeof blocks !== 'object') return false;
  return Object.values(blocks).some((entry) =>
    Array.isArray(entry) ? entry.length > 0 : Boolean(entry)
  );
}

/**
 * Registers a plugin's admin and storefront routes (`#/core/plugins/routes`):
 * the descriptors of `<surface>/routes/index.server.js` (the `routes` or
 * default export), each with the `Component` of the same path from
 * `<surface>/routes.client.js`.
 *
 * @param {import('#/core/extensions/discovery.server.js').DiscoveredExtension} extension
 * @returns {Promise<void>}
 */
async function loadPluginRoutes({ folder, load }) {
  for (const [surface, serverFile, clientFile] of ROUTE_MODULES) {
    const [serverMod, clientMod] = await Promise.all([
      load(serverFile),
      load(clientFile),
    ]);
    registerPluginRoutes(
      surface,
      folder,
      mergePluginRoutes(
        serverMod?.routes ?? serverMod?.default,
        clientMod?.routes ?? clientMod?.default
      )
    );
  }
}

/**
 * Discover and register plugins. Malformed packages (merge, slug/folder
 * assert, manifest validation), incompatible engines and React (contract 1)
 * plugins with UI are logged and skipped; duplicate slugs and missing package.json still throw. A plugin
 * with an incompatible engine is skipped before its modules are imported,
 * and route modules are imported only for registered plugins.
 *
 * @param {import('#/core/extensions/discovery.server.js').DiscoveredExtension[]} extensions
 * @returns {Promise<void>}
 */
export async function __discoverPluginsFrom(extensions) {
  const seenSlugs = new Set();
  const shopVersion = getAppVersion();

  for (const extension of extensions) {
    const { folder, dir, pkg, load } = extension;
    if (!pkg) {
      throw new Error(`Missing package.json for plugin folder "${folder}"`);
    }

    const engineCheck = checkExtensionEngine({
      shopVersion,
      engine: pkg?.bermooda?.engine,
      kind: 'plugin',
      id: pkg?.bermooda?.slug ?? folder,
    });
    if (!engineCheck.ok) {
      logger.error(
        { folder, reason: engineCheck.reason },
        'Skipping incompatible plugin'
      );
      continue;
    }

    // Plugin UI (routes, blocks) is `remix/component` code (contract 2).
    // Server-only plugins run under any contract. Skip React UI plugins
    // before importing them where the files tell; blocks declared elsewhere
    // are caught after import, before registration.
    let contract;
    try {
      contract = parseExtensionContract(pkg?.bermooda?.contract);
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed plugin');
      continue;
    }
    if (contract !== PLUGIN_UI_CONTRACT && hasUiFiles(dir)) {
      logReactPluginSkipped(folder, pkg, contract);
      continue;
    }

    // Import only plugins this shop can run.
    const mod = await load();

    /** @type {PluginManifest} */
    let manifest;
    try {
      const runtime = mod?.pluginManifest ?? mod?.default ?? {};
      manifest = /** @type {PluginManifest} */ (
        mergeExtensionPackage(pkg, runtime)
      );
      assertSlugMatchesFolder(manifest.slug, folder, 'plugin');
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed plugin');
      continue;
    }

    if (contract !== PLUGIN_UI_CONTRACT && hasBlocks(manifest)) {
      logReactPluginSkipped(folder, pkg, contract);
      continue;
    }

    // Duplicate detection stays outside the soft-skip path so it always aborts.
    if (seenSlugs.has(manifest.slug)) {
      throw new Error(`Duplicate plugin slug "${manifest.slug}"`);
    }

    try {
      register(manifest);
      seenSlugs.add(manifest.slug);
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed plugin');
      continue;
    }

    // Route modules only for registered plugins: the dispatchers serve no
    // other.
    await loadPluginRoutes(extension);
  }
}

/**
 * Register all installed plugins from `app/plugins/*` (runtime discovery,
 * see `#/core/extensions/discovery.server`), with their route modules.
 *
 * @returns {Promise<void>}
 */
export async function discoverPlugins() {
  await __discoverPluginsFrom(listExtensions('plugins'));
}

/**
 * Clears the in-memory plugin registry (tests only).
 *
 * @returns {void}
 */
export function __resetRegistry() {
  registry.clear();
  slugIndex.clear();
  __resetPluginRoutes();
}
