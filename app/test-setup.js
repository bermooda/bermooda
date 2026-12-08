import '@testing-library/jest-dom';
import { afterEach, vi } from 'vitest';

// Each test file gets its own in-memory queue database. Importing a module
// that defines a queue job starts polling, and vitest runs files in parallel
// processes: on one shared file their polling collided (`SQLITE_BUSY`).
process.env.QUEUE_DATABASE_PATH = ':memory:';

afterEach(() => {
  vi.clearAllMocks();
});
