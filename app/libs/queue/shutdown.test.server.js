// app/libs/queue/shutdown.test.server.js
// closeQueue() with the real LiteQuu on a queue file, unlike
// client.test.server.js.

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { expect } from 'remix/assert';

const dir = mkdtempSync(path.join(tmpdir(), 'bermooda-queue-'));
process.env.QUEUE_DATABASE_PATH = path.join(dir, 'queue.db');

const signalListeners = process.listenerCount('SIGTERM');
const {
  closeQueue,
  default: queue,
  defineQueueJob,
} = await import('#/libs/queue/client.server.js');

after(async () => {
  await queue.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('closeQueue', () => {
  it('leaves the signals to server.js', () => {
    expect(process.listenerCount('SIGTERM')).toBe(signalListeners);
  });

  it('waits for the running jobs and keeps the others for the next start', async () => {
    /** @type {number[]} */
    const started = [];
    /** @type {number[]} */
    const finished = [];
    const gate = Promise.withResolvers();
    const job = defineQueueJob('slow', {
      process: async ({ n }) => {
        started.push(n);
        await gate.promise;
        finished.push(n);
      },
      onFailed: { message: 'Slow job failed', source: 'test' },
    });

    // One more than LiteQuu runs at a time.
    const ids = Array.from({ length: 6 }, (_, n) => job.add({ n }));
    while (started.length < 5) await sleep(5);

    let closed = false;
    const closing = closeQueue().then(() => {
      closed = true;
    });
    const late = job.add({ n: 6 });
    await sleep(150);
    expect(closed).toBe(false);

    gate.resolve();
    await closing;
    await sleep(50);

    expect(finished.sort()).toEqual([0, 1, 2, 3, 4]);
    expect(started).toHaveLength(5);
    const statusOf = (id) => queue.getTask(id).status;
    expect(ids.map(statusOf)).toEqual([
      ...Array(5).fill('completed'),
      'pending',
    ]);
    expect(statusOf(late)).toBe('pending');
  });
});
