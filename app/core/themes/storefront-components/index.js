// Storefront theme component registry: theme discovery (`registerTheme`)
// fills it at startup, and storefront pages look components up by name and
// theme id when they render on the server.

import { indexThemeManifest } from '#/core/themes/discover-shared.js';

/** @type {Record<string, object>} theme id or slug → merged manifest */
const THEMES = {};

/**
 * Resolve a storefront page component by name and theme id.
 * Returns null when the theme is unknown or the component is missing —
 * callers must pass a real themeId (no silent fallback).
 *
 * @param {string} name
 * @param {string} [themeId]
 * @returns {unknown | null}
 */
export function getStorefrontComponent(name, themeId) {
  if (!themeId) return null;
  return THEMES[themeId]?.components?.[name] ?? null;
}

/**
 * Registers a storefront theme manifest for component lookup. Indexes by
 * package id and slug. Called by server-side `registerTheme`.
 *
 * @param {{ id: string, slug?: string }} manifest
 * @returns {void}
 */
export function registerStorefrontTheme(manifest) {
  indexThemeManifest(THEMES, manifest);
}
