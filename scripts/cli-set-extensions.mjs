#!/usr/bin/env node
/**
 * Sets activeTheme and enabledPlugins settings in the database.
 *
 * Used by the bermooda CLI (theme add --activate, plugin add --enable) and by
 * the contributor theme install script. Reads env vars:
 *
 *   BERMOODA_ACTIVE_THEME     — package id to activate (e.g. @bermooda/theme-default)
 *   BERMOODA_ENABLED_PLUGINS  — comma-separated package ids (full replace when set)
 *   BERMOODA_ENABLE_PLUGIN    — single package id to append if not already present
 *
 * When both BERMOODA_ENABLED_PLUGINS and BERMOODA_ENABLE_PLUGIN are set, the
 * full replace is applied first, then the single id is appended if missing.
 *
 * Nothing to do only when none of the three vars are set.
 *
 * Usage:
 *   node scripts/cli-set-extensions.mjs
 *   npm run cli:set-extensions
 */

// Load .env when present; variables already set win (as with dotenv). The
// database modules are imported afterwards: the schema picks SQLite or
// Postgres from DATABASE_URL when it loads.
try {
  process.loadEnvFile();
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const { closeDb, createDb } = await import('#/libs/db/client.server.js');
const { Setting } = await import('#/libs/db/schema/index.server.js');

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @param {string} key
 * @param {unknown} value
 */
async function upsertSetting(db, key, value) {
  const serialized = JSON.stringify(value);
  await db
    .insert(Setting)
    .values({ key, value: serialized })
    .onConflictDoUpdate({ target: Setting.key, set: { value: serialized } });
}

/**
 * @param {string} raw
 * @returns {string[]}
 */
function parseCommaSeparatedIds(raw) {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * @param {import('#/libs/db/client.server.js').Database} db
 * @returns {Promise<string[]>}
 */
async function readEnabledPlugins(db) {
  const row = await db.query.setting.findFirst({
    where: { key: 'enabledPlugins' },
  });
  if (!row?.value) return [];
  try {
    const parsed = JSON.parse(row.value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((id) => typeof id === 'string')
      .map((id) => id.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * @param {string[]} list
 * @param {string} id
 * @returns {string[]}
 */
function appendIfMissing(list, id) {
  if (list.includes(id)) return list;
  return [...list, id];
}

async function main() {
  const activeTheme = process.env.BERMOODA_ACTIVE_THEME?.trim() || '';
  const enabledPluginsRaw = process.env.BERMOODA_ENABLED_PLUGINS?.trim() || '';
  const enablePlugin = process.env.BERMOODA_ENABLE_PLUGIN?.trim() || '';

  if (!activeTheme && !enabledPluginsRaw && !enablePlugin) {
    console.log(
      'cli-set-extensions: nothing to do (set BERMOODA_ACTIVE_THEME, BERMOODA_ENABLED_PLUGINS, or BERMOODA_ENABLE_PLUGIN).'
    );
    return;
  }

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }
  const db = createDb();
  try {
    if (activeTheme) {
      await upsertSetting(db, 'activeTheme', activeTheme);
      console.log(`cli-set-extensions: activeTheme → ${activeTheme}`);
    }

    if (enabledPluginsRaw || enablePlugin) {
      /** @type {string[] | null} */
      let enabledPlugins = enabledPluginsRaw
        ? parseCommaSeparatedIds(enabledPluginsRaw)
        : null;

      if (enablePlugin) {
        if (enabledPlugins === null) {
          enabledPlugins = await readEnabledPlugins(db);
        }
        enabledPlugins = appendIfMissing(enabledPlugins, enablePlugin);
      }

      await upsertSetting(db, 'enabledPlugins', enabledPlugins);
      console.log(
        `cli-set-extensions: enabledPlugins → [${enabledPlugins.join(', ')}]`
      );
    }

    console.log('cli-set-extensions: done.');
  } finally {
    await closeDb(db);
  }
}

main().catch((err) => {
  console.error('cli-set-extensions failed:', err.message);
  process.exit(1);
});
