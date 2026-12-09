import db from '#/libs/db/index.server.js';
import { PluginData } from '#/libs/db/schema/index.server.js';

/**
 * Reads a JSON value from plugin-scoped storage.
 *
 * @param {string} pluginId
 * @param {string} key
 * @param {*} [fallback=null]
 * @returns {Promise<*>}
 */
export async function readPluginData(pluginId, key, fallback = null) {
  const row = await db.query.pluginData.findFirst({
    where: { pluginId, key },
  });
  if (!row) return fallback;

  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

/**
 * Writes a JSON-serializable value to plugin-scoped storage.
 *
 * @param {string} pluginId
 * @param {string} key
 * @param {*} value
 * @returns {Promise<void>}
 */
export async function writePluginData(pluginId, key, value) {
  const serialized = JSON.stringify(value);
  await db
    .insert(PluginData)
    .values({ pluginId, key, value: serialized })
    .onConflictDoUpdate({
      target: [PluginData.pluginId, PluginData.key],
      set: { value: serialized },
    });
}
