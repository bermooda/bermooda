// app/libs/db/write-queue/index.server.js
// SQLite has one writer at a time, and libsql waits for the lock in
// synchronous code: a write that starts while another transaction of this
// process is open blocks the event loop, so that transaction cannot finish,
// until the busy timeout fails the write (SQLITE_BUSY). Writes of one process
// therefore take turns here. Other processes are still waited for with the
// busy timeout.

import { AsyncLocalStorage } from 'node:async_hooks';

const READ_STATEMENT = /^\s*(select|pragma|explain)\b/i;

/**
 * Make the transactions and single writes of a SQLite database take turns.
 * Reads don't wait: in WAL mode they run beside a write.
 *
 * @template {{ transaction: Function, $client: any }} T
 * @param {T} db
 * @returns {T}
 */
export function queueWrites(db) {
  /** @type {AsyncLocalStorage<{ open: boolean }>} */
  const turn = new AsyncLocalStorage();
  /** @type {Promise<unknown>} */
  let last = Promise.resolve();

  /**
   * @template R
   * @param {() => Promise<R>} run
   * @returns {Promise<R>}
   */
  function takeTurn(run) {
    // Called from inside a transaction, on the client rather than on `tx`:
    // waiting for a turn would wait for that transaction forever.
    if (turn.getStore()?.open) return run();

    const result = last.then(() => {
      const state = { open: true };
      return turn.run(state, async () => {
        try {
          return await run();
        } finally {
          // Work the callback started but did not await waits again.
          state.open = false;
        }
      });
    });
    last = result.catch(() => {});
    return result;
  }

  const transaction = db.transaction.bind(db);
  db.transaction = (/** @type {any[]} */ ...args) =>
    takeTurn(() => transaction(...args));

  const client = db.$client;
  const batch = client.batch.bind(client);
  client.batch = (/** @type {any[]} */ ...args) =>
    takeTurn(() => batch(...args));
  const execute = client.execute.bind(client);
  client.execute = (
    /** @type {string | { sql: string }} */ statement,
    /** @type {any} */ values
  ) => {
    const text = typeof statement === 'string' ? statement : statement.sql;
    return READ_STATEMENT.test(text)
      ? execute(statement, values)
      : takeTurn(() => execute(statement, values));
  };

  return db;
}
