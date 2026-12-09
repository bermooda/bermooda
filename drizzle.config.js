// drizzle.config.js
// drizzle-kit configuration for the active dialect (`DATABASE_PROVIDER` /
// `DATABASE_URL`). Each dialect keeps its own migrations, under
// `db/migrations/sqlite` and `db/migrations/postgres`; `npm run db:generate`
// runs drizzle-kit once per dialect so both stay in step.

import { defineConfig } from 'drizzle-kit';

import { getDatabaseProvider } from '#/libs/db/provider/index.server.js';

// Load .env when present; variables already set win (as with dotenv).
try {
  process.loadEnvFile();
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

const provider = getDatabaseProvider();

export default defineConfig({
  dialect: provider === 'postgresql' ? 'postgresql' : 'sqlite',
  schema: './app/libs/db/schema/index.server.js',
  out: `./db/migrations/${provider === 'postgresql' ? 'postgres' : 'sqlite'}`,
  dbCredentials: { url: process.env.DATABASE_URL ?? 'file:./db/dev.db' },
});
