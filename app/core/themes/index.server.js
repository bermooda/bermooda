// app/core/themes/index.server.js
// Theme loader: define, register, and resolve storefront themes.

import {
  getCachedResult,
  invalidateCacheKey,
  invalidateCachePrefix,
} from '#/utils/cache/index.server.js';
import logger from '#/utils/logger.server.js';
import prisma from '#/libs/prisma.server.js';
import { listExtensions } from '#/core/extensions/discovery.server.js';
import {
  checkExtensionEngine,
  getAppVersion,
} from '#/core/extensions/engine.server.js';
import {
  SLUG_PATTERN,
  assertSlugMatchesFolder,
  parseExtensionContract,
} from '#/core/extensions/package-meta.js';
import { getPluginBlocksForSlot } from '#/core/plugins/index.server.js';
import { get, set } from '#/core/settings/index.server.js';
import { defineTheme } from '#/core/themes/define.js';
import { buildMergedThemeManifest } from '#/core/themes/discover-shared.js';
import {
  REQUIRED_MANIFEST_FIELDS,
  SLOT_NAMES,
} from '#/core/themes/manifest.js';
import { registerStorefrontTheme } from '#/core/themes/storefront-components/index.js';

export { SLOT_NAMES, defineTheme };

// ---------------------------------------------------------------------------
// In-memory theme registry
// ---------------------------------------------------------------------------

/** @type {Map<string, object>} theme id → validated manifest */
const _registry = new Map();
/** @type {Map<string, string>} theme slug → theme id */
const _slugIndex = new Map();

/**
 * A theme that discovery found but did not register.
 *
 * @typedef {Object} SkippedTheme
 * @property {string} folder - Folder name under `app/themes/`
 * @property {string | null} id - `package.json` `name`, when it has one
 * @property {string | null} title - `bermooda.title`, when it has one
 * @property {string | null} version - `package.json` `version`, when it has one
 * @property {'incompatible' | 'contract' | 'malformed'} reason - why it was skipped
 * @property {string} message - details for the merchant and the log
 */

/** @type {SkippedTheme[]} themes skipped by the last discovery, in folder order */
const _skipped = [];

/** The extension contract storefront themes must declare (`remix/component`). */
export const THEME_CONTRACT = 2;

let cachedThemeId = null;
let cachedAt = 0;
const PRELOAD_CACHE_TTL_MS = 60_000;

// ---------------------------------------------------------------------------
// validateRegisteredTheme
// ---------------------------------------------------------------------------

/**
 * Validates a fully merged theme manifest before registration.
 *
 * @param {Record<string, unknown>} manifest
 * @returns {object} the manifest, unchanged
 */
function validateRegisteredTheme(manifest) {
  if (manifest === null || typeof manifest !== 'object') {
    throw new TypeError('registerTheme: manifest must be a non-null object');
  }

  for (const field of REQUIRED_MANIFEST_FIELDS) {
    if (!manifest[field]) {
      throw new Error(
        `registerTheme: manifest is missing required field "${field}"`
      );
    }
  }

  for (const field of ['id', 'title', 'version', 'slug']) {
    if (typeof manifest[field] !== 'string' || !manifest[field].trim()) {
      throw new Error(
        `registerTheme: manifest field "${field}" must be a non-empty string`
      );
    }
  }

  if (!SLUG_PATTERN.test(manifest.slug)) {
    throw new Error(
      `registerTheme: manifest slug must be lowercase hyphenated, got "${manifest.slug}"`
    );
  }

  defineTheme(manifest);
  return manifest;
}

// ---------------------------------------------------------------------------
// registerTheme
// ---------------------------------------------------------------------------

/**
 * Validates and registers a theme manifest into the in-memory registry.
 * Typically called at application startup for bundled themes.
 *
 * @param {object} manifest
 * @returns {object} the validated manifest
 */
export function registerTheme(manifest) {
  const validated = validateRegisteredTheme(manifest);
  _registry.set(validated.id, validated);
  _slugIndex.set(validated.slug, validated.id);
  registerStorefrontTheme(validated);
  logger.info({ themeId: validated.id }, 'Theme registered');
  return validated;
}

// ---------------------------------------------------------------------------
// Registry helpers
// ---------------------------------------------------------------------------

/**
 * Returns all registered theme manifests.
 *
 * @returns {object[]}
 */
export function listRegisteredThemes() {
  return Array.from(_registry.values());
}

/**
 * Returns a registered theme manifest by id, or null.
 *
 * @param {string} themeId
 * @returns {object|null}
 */
export function getRegisteredTheme(themeId) {
  return _registry.get(themeId) ?? null;
}

/**
 * Returns a registered theme manifest by slug, or null.
 *
 * @param {string} slug
 * @returns {object|null}
 */
export function getRegisteredThemeBySlug(slug) {
  const themeId = _slugIndex.get(slug);
  return themeId ? getRegisteredTheme(themeId) : null;
}

/**
 * Returns the installed themes that discovery skipped (an incompatible
 * `bermooda.engine`, a React theme (contract 1), or a malformed package or
 * runtime export), so the admin
 * can tell merchants why a theme they installed is missing.
 *
 * @returns {SkippedTheme[]}
 */
export function listSkippedThemes() {
  return _skipped.map((theme) => ({ ...theme }));
}

/**
 * @param {string} folder
 * @param {Record<string, any>} pkg
 * @param {SkippedTheme['reason']} reason
 * @param {unknown} detail - an Error or a message
 */
function recordSkippedTheme(folder, pkg, reason, detail) {
  _skipped.push({
    folder,
    id: stringOrNull(pkg?.name),
    title: stringOrNull(pkg?.bermooda?.title),
    version: stringOrNull(pkg?.version),
    reason,
    message: detail instanceof Error ? detail.message : String(detail),
  });
}

/**
 * @param {unknown} value
 * @returns {string | null}
 */
function stringOrNull(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

// ---------------------------------------------------------------------------
// resolveActiveTheme
// ---------------------------------------------------------------------------

// Settings are stored JSON-encoded (see core/settings); accept legacy plain strings too.
function parseThemeId(raw) {
  if (raw == null) return null;
  try {
    const value = JSON.parse(raw);
    return typeof value === 'string' ? value : null;
  } catch {
    return raw;
  }
}

/**
 * Resolves the active theme manifest from the in-memory registry.
 * The active theme ID is read from `Setting.activeTheme` (TTL-cached, 5 min).
 *
 * @returns {Promise<object|null>} the active theme manifest, or null
 */
export async function resolveActiveTheme() {
  const themeId = await getCachedResult(
    'theme:active',
    async () => {
      const row = await prisma.setting.findUnique({
        where: { key: 'activeTheme' },
      });
      return parseThemeId(row?.value);
    },
    5 * 60 * 1000
  );

  if (!themeId) return null;

  // Primary lookup by package id; fall back to slug index for legacy stored values.
  const byId = _registry.get(themeId);
  if (byId) return byId;

  const resolvedId = _slugIndex.get(themeId);
  return resolvedId ? (_registry.get(resolvedId) ?? null) : null;
}

/**
 * Resolve and cache the active theme id for the current process.
 * @returns {Promise<string>}
 */
export async function preloadStorefrontTheme() {
  if (cachedThemeId && Date.now() - cachedAt < PRELOAD_CACHE_TTL_MS) {
    return cachedThemeId;
  }

  const theme = await resolveActiveTheme();
  cachedThemeId = theme?.id ?? '@bermooda/theme-default';
  cachedAt = Date.now();
  return cachedThemeId;
}

export function invalidateThemeCache() {
  cachedThemeId = null;
  cachedAt = 0;
}

// ---------------------------------------------------------------------------
// Admin theme settings
// ---------------------------------------------------------------------------

/**
 * Loads persisted values for a theme's manifest-driven settings.
 *
 * @param {object|null} manifest
 * @returns {Promise<Record<string, unknown>>}
 */
export async function loadThemeSettings(manifest) {
  if (!manifest?.settings?.length) return {};

  const entries = await Promise.all(
    manifest.settings.map(async (setting) => {
      const value = await get(`theme.${manifest.id}.${setting.key}`);
      return [setting.key, value ?? setting.default ?? ''];
    })
  );

  return Object.fromEntries(entries);
}

/**
 * Normalizes a single theme setting value from form data.
 *
 * @param {object} setting
 * @param {FormDataEntryValue|null} raw
 * @returns {unknown}
 */
export function parseThemeSettingValue(setting, raw) {
  if (setting.type === 'toggle') {
    return raw === 'on';
  }

  return raw ?? '';
}

/**
 * Persists theme settings from an admin form submission.
 *
 * @param {string} themeId
 * @param {object} manifest
 * @param {FormData} formData
 * @returns {Promise<void>}
 */
export async function saveThemeSettings(themeId, manifest, formData) {
  if (!manifest?.settings?.length) {
    throw new Error('No settings for theme');
  }

  await Promise.all(
    manifest.settings.map(async (setting) => {
      const value = parseThemeSettingValue(setting, formData.get(setting.key));
      await set(`theme.${themeId}.${setting.key}`, value);
    })
  );
}

/**
 * Normalize a theme setting value from a JSON object payload.
 *
 * @param {object} setting
 * @param {unknown} raw
 * @returns {unknown}
 */
export function parseThemeSettingJsonValue(setting, raw) {
  if (setting.type === 'toggle') {
    return Boolean(raw);
  }
  if (raw === undefined || raw === null) {
    return setting.default ?? '';
  }
  return raw;
}

/**
 * Persists theme settings from a JSON object (Admin API).
 *
 * @param {string} themeId
 * @param {object} manifest
 * @param {Record<string, unknown>} values
 * @returns {Promise<void>}
 */
export async function saveThemeSettingsValues(themeId, manifest, values = {}) {
  if (!manifest?.settings?.length) {
    throw Object.assign(new Error('No settings for theme'), {
      code: 'THEME_SETTINGS_INVALID',
      status: 400,
    });
  }

  await Promise.all(
    manifest.settings.map(async (setting) => {
      const value = Object.prototype.hasOwnProperty.call(values, setting.key)
        ? parseThemeSettingJsonValue(setting, values[setting.key])
        : (setting.default ?? (setting.type === 'toggle' ? false : ''));
      await set(`theme.${themeId}.${setting.key}`, value);
    })
  );
}

/**
 * Activates a theme by id and busts resolution caches.
 *
 * @param {string} themeId
 * @returns {Promise<void>}
 */
export async function setActiveTheme(themeId) {
  if (!themeId) {
    throw new Error('Missing themeId');
  }

  await set('activeTheme', themeId);
  invalidateCacheKey('theme:active');
  invalidateThemeCache();
  // Message catalogs embed the active theme — bust so the next request
  // merges catalogs for the newly selected theme.
  invalidateCachePrefix('i18n:');
}

// ---------------------------------------------------------------------------
// getSlotBlocks
// ---------------------------------------------------------------------------

/**
 * Returns the ordered list of plugin blocks for a given slot.
 *
 * @param {string} slotName
 * @returns {Promise<Array<{ pluginId: string, component: unknown }>>}
 */
export async function getSlotBlocks(slotName) {
  return getPluginBlocksForSlot(slotName);
}

/**
 * Returns a slot-keyed map of plugin blocks for the requested slot names.
 *
 * @param {string[]} slotNames
 * @returns {Promise<Record<string, Array<{ pluginId: string, component: unknown }>>>}
 */
export async function getSlotBlocksMap(slotNames = []) {
  const entries = await Promise.all(
    slotNames.map(async (slotName) => [slotName, await getSlotBlocks(slotName)])
  );

  return Object.fromEntries(entries);
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

/**
 * Discover and register themes. Malformed packages (merge, slug/folder
 * assert, registerTheme validation) are logged and skipped; incompatible
 * engines are soft-skipped before their module is imported; duplicate slugs
 * and missing package.json still throw. Skipped themes are listed by
 * `listSkippedThemes()`.
 *
 * @param {import('#/core/extensions/discovery.server.js').DiscoveredExtension[]} extensions
 * @returns {Promise<void>}
 */
export async function __discoverThemesFrom(extensions) {
  const seenSlugs = new Set();
  const shopVersion = getAppVersion();
  _skipped.length = 0;

  for (const { folder, pkg, load } of extensions) {
    if (!pkg) {
      throw new Error(`Missing package.json for theme folder "${folder}"`);
    }

    const engineCheck = checkExtensionEngine({
      shopVersion,
      engine: pkg?.bermooda?.engine,
      kind: 'theme',
      id: pkg?.bermooda?.slug ?? folder,
    });
    if (!engineCheck.ok) {
      logger.error(
        { folder, reason: engineCheck.reason },
        'Skipping incompatible theme'
      );
      recordSkippedTheme(folder, pkg, 'incompatible', engineCheck.reason);
      continue;
    }

    // Storefront themes are `remix/component` code (contract 2). A React
    // theme (contract 1, or no `bermooda.contract`) cannot render, so skip
    // it before importing its React modules.
    let contract;
    try {
      contract = parseExtensionContract(pkg?.bermooda?.contract);
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed theme');
      recordSkippedTheme(folder, pkg, 'malformed', err);
      continue;
    }
    if (contract !== THEME_CONTRACT) {
      const reason = `Theme "${pkg?.bermooda?.slug ?? folder}" uses extension contract ${contract} (React); this shop renders contract ${THEME_CONTRACT} (remix/component) themes`;
      logger.error({ folder, reason }, 'Skipping incompatible theme');
      recordSkippedTheme(folder, pkg, 'contract', reason);
      continue;
    }

    // Import only themes this shop can run.
    const mod = await load();

    /** @type {Record<string, unknown>} */
    let manifest;
    /** @type {string} */
    let slug;
    try {
      const runtime =
        /** @type {Record<string, unknown>} */ (mod?.default) ?? {};
      manifest = buildMergedThemeManifest(pkg, runtime);
      slug = /** @type {string} */ (manifest.slug);
      assertSlugMatchesFolder(slug, folder, 'theme');
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed theme');
      recordSkippedTheme(folder, pkg, 'malformed', err);
      continue;
    }

    // Duplicate detection stays outside the soft-skip path so it always aborts.
    if (seenSlugs.has(slug)) {
      throw new Error(`Duplicate theme slug "${slug}"`);
    }

    try {
      registerTheme(manifest);
      seenSlugs.add(slug);
    } catch (err) {
      logger.error({ folder, err }, 'Skipping malformed theme');
      recordSkippedTheme(folder, pkg, 'malformed', err);
    }
  }
}

/**
 * Register all installed themes from `app/themes/*` (runtime discovery, see
 * `#/core/extensions/discovery.server`). Malformed packages are logged and
 * skipped; incompatible engines and React (contract 1) themes are
 * soft-skipped; duplicate slugs and missing
 * package.json still throw.
 *
 * @returns {Promise<void>}
 */
export async function discoverThemes() {
  await __discoverThemesFrom(listExtensions('themes'));
}

// ---------------------------------------------------------------------------
// Internal exports (for testing)
// ---------------------------------------------------------------------------

export function __resetRegistry() {
  _registry.clear();
  _slugIndex.clear();
  _skipped.length = 0;
  invalidateThemeCache();
}

export { _registry, _slugIndex };
