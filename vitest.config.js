import { configDefaults, defineConfig } from 'vitest/config';

import { nodeTestFiles } from './scripts/test-node.mjs';

// Phase 7: files that moved to `node:test` run with `npm run test:node`.
const onNodeTest = nodeTestFiles();

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'happy-dom',
          globals: true,
          include: ['app/**/*.test.jsx', 'app/**/*.test.js'],
          exclude: [
            'app/**/*.test.server.js',
            'app/**/*.test.server.jsx',
            'app/routes/**/*.test.jsx',
            'app/routes/**/*.test.js',
            ...onNodeTest,
          ],
          setupFiles: ['./app/test-setup.js'],
        },
      },
      {
        test: {
          name: 'server',
          environment: 'node',
          globals: true,
          include: [
            'app/**/*.test.server.js',
            'app/**/*.test.server.jsx',
            'app/routes/**/*.test.jsx',
            'app/routes/**/*.test.js',
            'scripts/**/*.test.mjs',
          ],
          exclude: [...configDefaults.exclude, ...onNodeTest],
          setupFiles: ['./app/test-setup.js'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['app/core/**'],
      thresholds: {
        'app/core/**': {
          statements: 80,
          branches: 80,
          functions: 80,
          lines: 80,
        },
      },
    },
  },
});
