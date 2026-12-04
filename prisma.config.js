import { defineConfig, env } from 'prisma/config';

// Load .env when present; variables already set win (as with dotenv).
try {
  process.loadEnvFile();
} catch (error) {
  if (error?.code !== 'ENOENT') throw error;
}

export default defineConfig({
  datasource: {
    url: env('DATABASE_URL'),
  },
});
