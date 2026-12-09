// app/test/global-setup.js
// `remix test` runs `globalSetup` once, in the runner process, before it
// forks a worker process per test file; the workers inherit `process.env`.

export function globalSetup() {
  // Each test file gets its own in-memory queue database. Importing a module
  // that defines a queue job starts polling, and test files run in parallel
  // processes: on one shared file their polling collided (`SQLITE_BUSY`).
  process.env.QUEUE_DATABASE_PATH = ':memory:';
  // As under Vitest: without it the app runs in development mode, where the
  // asset server watches files and the logger pretty-prints in a worker
  // thread, and neither lets a test process exit.
  process.env.NODE_ENV ??= 'test';
}
