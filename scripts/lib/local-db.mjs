// Opens the shop's local SQLite database for dev/test tooling. Refuses
// anything but a `file:` DATABASE_URL so scripts can't touch a shared or
// production database by accident.

import path from 'node:path';

/**
 * Resolves the SQLite file behind DATABASE_URL.
 *
 * @param {string} root - shop root directory
 * @param {string} [databaseUrl]
 * @returns {string} absolute file path
 */
export function resolveLocalSqlitePath(
  root,
  databaseUrl = process.env.DATABASE_URL ?? 'file:./prisma/dev.db'
) {
  if (!databaseUrl.startsWith('file:')) {
    throw new Error(
      'Only a local SQLite database is supported here (DATABASE_URL=file:…)'
    );
  }
  return path.resolve(root, databaseUrl.slice('file:'.length));
}

/**
 * @param {string} root - shop root directory
 * @param {{ readonly?: boolean }} [options]
 * @returns {Promise<import('better-sqlite3').Database>}
 */
export async function openLocalSqlite(root, { readonly = false } = {}) {
  const { default: Database } = await import('better-sqlite3');
  return new Database(resolveLocalSqlitePath(root), {
    readonly,
    fileMustExist: true,
  });
}
