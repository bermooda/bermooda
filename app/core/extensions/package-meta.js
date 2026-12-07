// app/core/extensions/package-meta.js
// Client-safe: imported by the storefront theme registry, so keep it free of
// Node-only and heavy deps. Semver range checks live in `engine.server.js` and
// run in server discovery before packages are merged.

/** @typedef {{ id: string, title: string, version: string, description?: string, slug: string, engine: string, contract: ExtensionContract, settings?: unknown }} ExtensionPackageMeta */

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * The extension contracts, declared in `package.json` `bermooda.contract`:
 * `1` for React components (the default when the field is missing), `2` for
 * `remix/component` components. The semver `bermooda.engine` check cannot
 * tell them apart while bermooda is below 1.0
 * (docs/superpowers/plans/2026-12-03-remix-v3-migration.md §3).
 *
 * @typedef {1 | 2} ExtensionContract
 */

/** @type {readonly ExtensionContract[]} */
export const EXTENSION_CONTRACTS = Object.freeze([1, 2]);

/** The contract of an extension that does not declare one (React). */
export const DEFAULT_EXTENSION_CONTRACT = 1;

/**
 * Reads `bermooda.contract`: missing means {@link DEFAULT_EXTENSION_CONTRACT}.
 *
 * @param {unknown} value
 * @returns {ExtensionContract}
 * @throws {Error} when the value is not a known contract
 */
export function parseExtensionContract(value) {
  if (value === undefined) return DEFAULT_EXTENSION_CONTRACT;
  if (EXTENSION_CONTRACTS.includes(/** @type {ExtensionContract} */ (value))) {
    return /** @type {ExtensionContract} */ (value);
  }
  throw new Error(
    `Extension package bermooda.contract must be one of ${EXTENSION_CONTRACTS.join(', ')}, got ${JSON.stringify(value)}`
  );
}

/**
 * @param {unknown} value
 * @param {string} label
 * @returns {string}
 */
function requireNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Extension package missing required field: "${label}"`);
  }
  return value.trim();
}

/**
 * @param {unknown} pkg
 * @returns {ExtensionPackageMeta}
 */
export function parseExtensionPackage(pkg) {
  if (!pkg || typeof pkg !== 'object') {
    throw new Error('Extension package.json must be an object');
  }

  const bermooda =
    /** @type {{ title?: unknown, slug?: unknown, engine?: unknown, contract?: unknown, settings?: unknown }} */ (
      /** @type {Record<string, unknown>} */ (pkg).bermooda
    );
  if (!bermooda || typeof bermooda !== 'object') {
    throw new Error(
      'Extension package.json missing required "bermooda" object'
    );
  }

  const id = requireNonEmptyString(
    /** @type {Record<string, unknown>} */ (pkg).name,
    'name'
  );
  const version = requireNonEmptyString(
    /** @type {Record<string, unknown>} */ (pkg).version,
    'version'
  );
  const title = requireNonEmptyString(bermooda.title, 'bermooda.title');
  const slug = requireNonEmptyString(bermooda.slug, 'bermooda.slug');

  if (!SLUG_PATTERN.test(slug)) {
    throw new Error(
      `Extension package bermooda.slug must be lowercase hyphenated, got "${slug}"`
    );
  }

  const engine = requireNonEmptyString(bermooda.engine, 'bermooda.engine');
  const contract = parseExtensionContract(bermooda.contract);

  /** @type {ExtensionPackageMeta} */
  const meta = { id, version, title, slug, engine, contract };

  const description = /** @type {Record<string, unknown>} */ (pkg).description;
  if (typeof description === 'string' && description.trim()) {
    meta.description = description.trim();
  }
  if (bermooda.settings !== undefined) {
    meta.settings = bermooda.settings;
  }

  return meta;
}

/**
 * @param {unknown} pkg
 * @param {Record<string, unknown>} [runtime]
 * @returns {Record<string, unknown>}
 */
export function mergeExtensionPackage(pkg, runtime = {}) {
  const meta = parseExtensionPackage(pkg);
  return {
    ...runtime,
    ...meta,
    settings: meta.settings ?? runtime.settings,
  };
}

/**
 * @param {string} slug
 * @param {string} folderName
 * @param {string} kind
 */
export function assertSlugMatchesFolder(slug, folderName, kind) {
  if (slug !== folderName) {
    throw new Error(
      `${kind} folder "${folderName}" must match bermooda.slug "${slug}"`
    );
  }
}
