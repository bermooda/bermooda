// app/test/setup-database.js
// Preloaded into every test process by `scripts/test.mjs` (`--import`): gives
// the process its own copy of the migrated test database before any test
// module creates the database client (`app/test/database.js`). The runner
// process, which runs no tests, gets none.

import { useTestDatabase } from '#/test/database.js';

if (process.env.NODE_TEST_CONTEXT) {
  await useTestDatabase();
}
