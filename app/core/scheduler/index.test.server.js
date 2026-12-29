// app/core/scheduler/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { JobSchedule } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/libs/error/index.server.js', { handleError: fn() });

const { handleError } = await import('#/libs/error/index.server.js');
const { createScheduler } = await import('#/core/scheduler/index.server.js');

const HOUR = 60 * 60 * 1000;

/** Make every job due, as when an interval has passed. */
const makeDue = (since = 1000) =>
  db.update(JobSchedule).set({ nextRunAt: new Date(Date.now() - since) });

/** Start the due jobs and wait for them. */
async function runDue(scheduler) {
  await scheduler.tick();
  await scheduler.idle();
}

describe('createScheduler', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('runs a new job at once, then once per interval', async () => {
    const run = fn();
    const scheduler = createScheduler([{ name: 'job', everyMs: HOUR, run }]);

    const before = Date.now();
    await runDue(scheduler);
    await runDue(scheduler);
    expect(run).toHaveBeenCalledTimes(1);
    const [row] = await db.query.jobSchedule.findMany();
    expect(row.name).toBe('job');
    expect(row.nextRunAt.getTime()).toBeGreaterThanOrEqual(before + HOUR);

    await makeDue();
    await runDue(scheduler);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('catches up once after downtime', async () => {
    const run = fn();
    await insertRow(JobSchedule, {
      name: 'job',
      nextRunAt: new Date(Date.now() - 100 * HOUR),
    });
    const scheduler = createScheduler([{ name: 'job', everyMs: HOUR, run }]);

    for (let i = 0; i < 3; i++) await runDue(scheduler);

    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs a due job in one of several processes', async () => {
    const run = fn();
    const schedulers = Array.from({ length: 5 }, () =>
      createScheduler([{ name: 'job', everyMs: HOUR, run }])
    );

    await Promise.all(schedulers.map(runDue));
    expect(run).toHaveBeenCalledTimes(1);

    await makeDue();
    await Promise.all(schedulers.map(runDue));
    expect(run).toHaveBeenCalledTimes(2);
    expect(handleError).not.toHaveBeenCalled();
  });

  it('runs a perProcess job in every process', async () => {
    const run = fn();
    const jobs = [{ name: 'files', everyMs: HOUR, run, perProcess: true }];
    const [one, two] = [createScheduler(jobs), createScheduler(jobs)];

    await runDue(one);
    await runDue(two);
    await runDue(one);

    expect(run).toHaveBeenCalledTimes(2);
    expect(await db.query.jobSchedule.findMany()).toEqual([]);
  });

  it('alerts about a failing job, runs the others and tries again later', async () => {
    const boom = new Error('boom');
    const failing = fn(async () => {
      throw boom;
    });
    const other = fn();
    const scheduler = createScheduler([
      { name: 'failing', everyMs: HOUR, run: failing },
      { name: 'other', everyMs: HOUR, run: other },
    ]);

    await runDue(scheduler);
    expect(other).toHaveBeenCalledTimes(1);
    expect(handleError).toHaveBeenCalledTimes(1);
    expect(handleError).toHaveBeenCalledWith(boom, {
      message: 'Scheduled job "failing" failed',
      source: 'core/scheduler failing',
    });

    await makeDue();
    await runDue(scheduler);
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('does not start a job that is still running', async () => {
    const gate = Promise.withResolvers();
    const run = fn(() => gate.promise);
    const scheduler = createScheduler([{ name: 'job', everyMs: HOUR, run }]);

    await scheduler.tick();
    await makeDue();
    await scheduler.tick();
    expect(run).toHaveBeenCalledTimes(1);

    gate.resolve();
    await scheduler.idle();
    await runDue(scheduler);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('start() keeps looking for due jobs until stop()', async () => {
    const runs = [];
    const second = Promise.withResolvers();
    const scheduler = createScheduler(
      [
        {
          name: 'job',
          everyMs: 1,
          run: () => {
            runs.push(1);
            if (runs.length === 2) second.resolve();
          },
        },
      ],
      { tickMs: 5 }
    );

    // The scheduler's timer does not keep the process alive.
    const alive = setInterval(() => {}, 1000);
    scheduler.start();
    await second.promise;
    await scheduler.stop();
    const count = runs.length;

    await new Promise((resolve) => setTimeout(resolve, 50));
    clearInterval(alive);
    expect(runs).toHaveLength(count);
  });

  it('stop() waits for the running job and starts no other', async () => {
    const gate = Promise.withResolvers();
    const scheduler = createScheduler([
      { name: 'job', everyMs: HOUR, run: () => gate.promise },
    ]);
    await scheduler.tick();

    let stopped = false;
    const stopping = scheduler.stop().then(() => {
      stopped = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stopped).toBe(false);

    gate.resolve();
    await stopping;
  });
});

describe('scheduledJobs', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('have unique names and all run on an empty shop', async () => {
    const { scheduledJobs } = await import('#/core/scheduler/jobs.server.js');
    const names = scheduledJobs.map((job) => job.name);
    expect(new Set(names).size).toBe(names.length);

    await runDue(createScheduler(scheduledJobs));

    expect(handleError).not.toHaveBeenCalled();
    const rows = await db.query.jobSchedule.findMany();
    expect(rows.map((row) => row.name).sort()).toEqual(
      scheduledJobs
        .filter((job) => !job.perProcess)
        .map((job) => job.name)
        .sort()
    );
  });
});
