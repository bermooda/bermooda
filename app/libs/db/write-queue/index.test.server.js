// SQLite only: `createDb` queues the writes of a SQLite database. Uses its own
// file, not the test process's database.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, it } from 'node:test';

import { sql } from 'drizzle-orm';
import { expect } from 'remix/assert';

import { closeDb, createDb } from '#/libs/db/client.server.js';

const file = path.join(tmpdir(), `bermooda-write-queue-${process.pid}.db`);
const db = createDb({ url: `file:${file}`, provider: 'sqlite' });

const add = (/** @type {any} */ client, /** @type {string} */ name) =>
  client.run(sql`INSERT INTO entry (name) VALUES (${name})`);
const names = async () =>
  (await db.all(sql`SELECT name FROM entry ORDER BY rowid`)).map(
    (/** @type {any} */ row) => row.name
  );
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

before(async () => {
  await db.run(sql`PRAGMA journal_mode = WAL`);
  await db.run(sql`CREATE TABLE entry (name TEXT)`);
});
beforeEach(() => db.run(sql`DELETE FROM entry`));
after(async () => {
  await closeDb(db);
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${file}${suffix}`, { force: true });
  }
});

describe('queueWrites', () => {
  it('runs transactions and single writes one after the other', async () => {
    await Promise.all([
      db.transaction(async (tx) => {
        await add(tx, 'a1');
        await tick();
        await add(tx, 'a2');
      }),
      add(db, 'b'),
      db.transaction((tx) => add(tx, 'c')),
    ]);

    // Nothing is written in the middle of the first transaction.
    const [first, second, ...others] = await names();
    expect([first, second]).toEqual(['a1', 'a2']);
    expect(others.sort()).toEqual(['b', 'c']);
  });

  it('does not make reads wait for an open transaction', async () => {
    let seen;
    await db.transaction(async (tx) => {
      await add(tx, 'a');
      seen = await names();
    });

    expect(seen).toEqual([]);
    expect(await names()).toEqual(['a']);
  });

  it('goes on after a transaction that fails', async () => {
    const failed = db.transaction(async (tx) => {
      await add(tx, 'a');
      throw new Error('no');
    });
    const next = add(db, 'b');

    await expect(failed).rejects.toThrow('no');
    await next;
    expect(await names()).toEqual(['b']);
  });

  it('queues a write a transaction started and did not wait for', async () => {
    let late;
    await db.transaction(async (tx) => {
      late = tick().then(() => add(db, 'late'));
      await add(tx, 'a');
    });
    const other = db.transaction(async (tx) => {
      await add(tx, 'b1');
      await tick();
      await tick();
      await add(tx, 'b2');
    });
    await Promise.all([late, other]);

    expect(await names()).toEqual(['a', 'b1', 'b2', 'late']);
  });
});
