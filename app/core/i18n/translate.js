// app/core/i18n/translate.js
// Message lookup and interpolation, shared by components (server and
// islands), emails and plugins. No framework imports.

/**
 * Resolves a dot-notation key against a nested messages object.
 * Tries nested traversal first; falls back to flat key lookup.
 *
 * @param {string} key
 * @param {Record<string, any>} messages
 * @returns {string|undefined}
 */
export function resolveMessageKey(key, messages) {
  if (!key || !messages) return undefined;

  const parts = key.split('.');
  let current = messages;
  for (const part of parts) {
    if (current == null || typeof current !== 'object') {
      current = undefined;
      break;
    }
    current = current[part];
  }

  if (typeof current === 'string') return current;

  return typeof messages[key] === 'string' ? messages[key] : undefined;
}

/**
 * Pure translation helper — usable on client and server without hooks.
 *
 * @param {string} key
 * @param {Record<string, string|number>} params
 * @param {Record<string, any>} messages
 * @returns {string}
 */
export function translate(key, params = {}, messages = {}) {
  const value = resolveMessageKey(key, messages);

  if (typeof value !== 'string') return key;

  if (params && Object.keys(params).length > 0) {
    return value.replace(/\{(\w+)\}/g, (_, name) =>
      Object.prototype.hasOwnProperty.call(params, name)
        ? String(params[name])
        : `{${name}}`
    );
  }

  return value;
}
