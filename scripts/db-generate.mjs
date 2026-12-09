#!/usr/bin/env node
// scripts/db-generate.mjs
// `npm run db:generate -- --name <change>`: generates the migration for a
// schema change (`app/libs/db/schema/`) in both dialects, with drizzle-kit:
// `db/migrations/sqlite/<timestamp>_<change>/` and the same under
// `db/migrations/postgres/`. Other arguments go to `drizzle-kit generate`
// (`--custom` makes an empty migration to fill in by hand, e.g. for data).

import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);

if (!args.some((arg) => arg === '--name' || arg.startsWith('--name='))) {
  console.error('Usage: npm run db:generate -- --name <snake_case_change>');
  process.exit(1);
}

for (const provider of ['sqlite', 'postgresql']) {
  console.log(`\n${provider}:`);
  const result = spawnSync(
    'npx',
    ['drizzle-kit', 'generate', '--config=drizzle.config.js', ...args],
    {
      cwd: ROOT,
      stdio: 'inherit',
      // The config and schema pick the dialect from DATABASE_PROVIDER.
      env: { ...process.env, DATABASE_PROVIDER: provider },
    }
  );
  if (result.status !== 0) process.exit(result.status ?? 1);
}
