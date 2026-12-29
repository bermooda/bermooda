// app/libs/db/batch/index.server.js
// Bulk deletes and updates in small statements, so that clearing a large
// backlog neither locks the database for long nor fills its log at once.

/** Rows per statement. */
export const BATCH_SIZE = 500;

/**
 * Run `runBatch` until it handles fewer rows than it may.
 *
 * @param {(limit: number) => Promise<number>} runBatch - handles at most
 *   `limit` rows, which then no longer match, and returns how many it handled
 * @param {number} [limit]
 * @returns {Promise<number>} rows handled in total
 */
export async function inBatches(runBatch, limit = BATCH_SIZE) {
  let total = 0;
  for (;;) {
    const count = await runBatch(limit);
    total += count;
    if (count < limit) return total;
  }
}
