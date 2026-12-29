// app/core/scheduler/index.server.js
// Runs the recurring jobs of `./jobs.server.js`. server.js starts it once the
// shop is ready and stops it on shutdown.
//
// Any number of processes may run it on one database: before a job runs, its
// `JobSchedule` row is claimed by moving `nextRunAt` one interval past now,
// in an UPDATE that only one process can win. A shop that was down for a week
// therefore runs each job once when it is back, not once per missed interval.

import { and, eq, lte } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { JobSchedule } from '#/libs/db/schema/index.server.js';
import { handleError } from '#/libs/error/index.server.js';

/**
 * @typedef {object} ScheduledJob
 * @property {string} name - unique; the key of its `JobSchedule` row
 * @property {number} everyMs - time between runs
 * @property {() => unknown} run - may run again after a failure or a restart,
 *   so it must be safe to repeat
 * @property {boolean} [perProcess] - run in every process instead of one, for
 *   work on files of the machine (the schedule then lives in memory)
 */

/** How often the scheduler looks for due jobs. */
export const TICK_MS = 60_000;

/**
 * @param {ScheduledJob[]} jobs
 * @param {{ tickMs?: number }} [options]
 */
export function createScheduler(jobs, { tickMs = TICK_MS } = {}) {
  /** @type {Map<string, Promise<void>>} jobs running in this process */
  const running = new Map();
  /** @type {Map<string, number>} next run of the `perProcess` jobs */
  const nextLocalRun = new Map();
  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  /** @type {Promise<void> | null} */
  let ticking = null;
  let stopped = false;
  let tickFailed = false;

  /**
   * @param {ScheduledJob} job
   * @returns {Promise<void>} never rejects
   */
  async function run(job) {
    try {
      const result = await job.run();
      logger.debug({ job: job.name, result }, 'Scheduled job done');
    } catch (error) {
      handleError(error, {
        message: `Scheduled job "${job.name}" failed`,
        source: `core/scheduler ${job.name}`,
      });
    }
  }

  /**
   * Whether this process may run `job` now.
   *
   * @param {ScheduledJob} job
   * @param {Map<string, Date>} schedule
   * @param {number} now
   */
  async function claim(job, schedule, now) {
    const next = now + job.everyMs;

    if (job.perProcess) {
      if ((nextLocalRun.get(job.name) ?? 0) > now) return false;
      nextLocalRun.set(job.name, next);
      return true;
    }

    const nextRunAt = schedule.get(job.name);
    if (nextRunAt && nextRunAt.getTime() > now) return false;
    if (!nextRunAt) {
      // A new job is due at once. Another process may insert it first.
      await db
        .insert(JobSchedule)
        .values({ name: job.name, nextRunAt: new Date(now) })
        .onConflictDoNothing();
    }

    const claimed = await db
      .update(JobSchedule)
      .set({ nextRunAt: new Date(next) })
      .where(
        and(
          eq(JobSchedule.name, job.name),
          lte(JobSchedule.nextRunAt, new Date(now))
        )
      )
      .returning({ id: JobSchedule.id });
    return claimed.length > 0;
  }

  /** Claim the due jobs and start them. */
  async function startDueJobs() {
    try {
      const rows = await db.select().from(JobSchedule);
      const schedule = new Map(rows.map((row) => [row.name, row.nextRunAt]));

      for (const job of jobs) {
        // Still running here: due again at the first tick after it ends.
        if (running.has(job.name)) continue;
        if (stopped) return;
        if (!(await claim(job, schedule, Date.now()))) continue;
        running.set(
          job.name,
          run(job).finally(() => running.delete(job.name))
        );
      }
      tickFailed = false;
    } catch (error) {
      // One alert per outage, not one per minute.
      if (!tickFailed) {
        handleError(error, {
          message: 'Scheduler could not read or claim its jobs',
          source: 'core/scheduler',
        });
      }
      tickFailed = true;
    }
  }

  /**
   * Start the jobs that are due.
   *
   * @returns {Promise<void>} resolves when they are claimed and started
   */
  function tick() {
    ticking ??= startDueJobs().finally(() => {
      ticking = null;
    });
    return ticking;
  }

  /** Resolves when no job is running in this process. */
  async function idle() {
    await ticking;
    await Promise.all(running.values());
  }

  return {
    tick,
    idle,

    /** Look for due jobs now and then every `tickMs`. */
    start() {
      if (timer || stopped) return;
      void tick();
      timer = setInterval(() => void tick(), tickMs);
      timer.unref();
    },

    /**
     * Start no more jobs.
     *
     * @returns {Promise<void>} resolves when the running ones are done
     */
    async stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
      await idle();
    },
  };
}
