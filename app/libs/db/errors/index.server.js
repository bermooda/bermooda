// app/libs/db/errors/index.server.js
// Database errors that callers handle, the same on SQLite and Postgres.
// Drizzle wraps driver errors (`DrizzleQueryError`), so the driver's code is
// on the error or one of its causes.

/** A unique index refused the row. */
export const DB_UNIQUE_VIOLATION = 'DB_UNIQUE_VIOLATION';
/** A foreign key refused the row or the delete. */
export const DB_FOREIGN_KEY_VIOLATION = 'DB_FOREIGN_KEY_VIOLATION';
/** An update or delete found no row (`recordNotFound`). */
export const DB_RECORD_NOT_FOUND = 'DB_RECORD_NOT_FOUND';

/**
 * @param {any} error
 * @returns {Generator<any>}
 */
function* chain(error) {
  for (let current = error, depth = 0; current && depth < 5; depth++) {
    yield current;
    current = current.cause;
  }
}

/**
 * The `DB_*` code of a database error, or `null` for any other error.
 *
 * @param {unknown} error
 * @returns {null | typeof DB_UNIQUE_VIOLATION | typeof DB_FOREIGN_KEY_VIOLATION | typeof DB_RECORD_NOT_FOUND}
 */
export function databaseErrorCode(error) {
  for (const current of chain(error)) {
    const code = current.code;
    const extended = current.extendedCode;
    if (code === DB_RECORD_NOT_FOUND) return DB_RECORD_NOT_FOUND;
    // Postgres SQLSTATE
    if (code === '23505') return DB_UNIQUE_VIOLATION;
    if (code === '23503') return DB_FOREIGN_KEY_VIOLATION;
    // SQLite (libsql)
    if (
      extended === 'SQLITE_CONSTRAINT_UNIQUE' ||
      extended === 'SQLITE_CONSTRAINT_PRIMARYKEY'
    ) {
      return DB_UNIQUE_VIOLATION;
    }
    if (extended === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
      return DB_FOREIGN_KEY_VIOLATION;
    }
    if (typeof current.message === 'string') {
      if (/UNIQUE constraint failed/.test(current.message)) {
        return DB_UNIQUE_VIOLATION;
      }
      if (/FOREIGN KEY constraint failed/.test(current.message)) {
        return DB_FOREIGN_KEY_VIOLATION;
      }
    }
  }
  return null;
}

/** @param {unknown} error */
export function isUniqueViolation(error) {
  return databaseErrorCode(error) === DB_UNIQUE_VIOLATION;
}

/** @param {unknown} error */
export function isRecordNotFound(error) {
  return databaseErrorCode(error) === DB_RECORD_NOT_FOUND;
}

/**
 * The error for an update or delete that matched no row (Prisma threw
 * `P2025` there).
 *
 * @param {string} [message]
 */
export function recordNotFound(message = 'Record not found') {
  return Object.assign(new Error(message), { code: DB_RECORD_NOT_FOUND });
}

/**
 * The row an update or delete `.returning()` gave, or `recordNotFound()`.
 *
 * @template T
 * @param {T[]} rows
 * @param {string} [message]
 * @returns {T}
 */
export function oneRow(rows, message) {
  const [row] = rows;
  if (row === undefined) throw recordNotFound(message);
  return row;
}
