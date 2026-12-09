#!/usr/bin/env node
// scripts/db-migrate.mjs
// `npm run db:migrate`: applies the pending Drizzle migrations to
// DATABASE_URL (SQLite or Postgres). A database Prisma created is taken over
// first (`#/libs/db/migrate/index.server.js`). Safe to run on every deploy.

import { closeDb, createDb } from '#/libs/db/client.server.js';
import { migrateDatabase } from '#/libs/db/migrate/index.server.js';
import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';

const provider = getDatabaseProvider();
const db = createDb({ provider });
try {
  await migrateDatabase(db, {
    provider,
    log: (message) => console.log(message),
  });
  console.log(`Database is up to date (${provider}).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await closeDb(db);
}
