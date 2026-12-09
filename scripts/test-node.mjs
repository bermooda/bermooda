#!/usr/bin/env node
// scripts/test-node.mjs
// Phase 7 (temporary): runs the test files that already moved from Vitest to
// `node:test`, the ones that import it. `vitest.config.js` excludes the same
// files. Once every file has moved, `npm run test` calls `node --test` itself
// and this script goes.
//
// Usage: node scripts/test-node.mjs [--coverage] [node --test flags…]

import { spawnSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Where tests live (the Vitest `include` globs of both projects). */
const TEST_GLOBS = [
  'app/**/*.test.js',
  'app/**/*.test.jsx',
  'app/**/*.test.server.js',
  'app/**/*.test.server.jsx',
  'scripts/**/*.test.mjs',
];

const NODE_TEST_IMPORT = /^import\s[^;]*\sfrom\s+'node:test';/m;

/**
 * Test files that run on `node:test`, relative to the repository root.
 *
 * @param {string} [cwd]
 * @returns {string[]}
 */
export function nodeTestFiles(cwd = ROOT) {
  return globSync(TEST_GLOBS, {
    cwd,
    exclude: (path) =>
      path.includes('node_modules') ||
      /^app\/(themes|plugins)\/[^/]+\//.test(path),
  })
    .filter((file) =>
      NODE_TEST_IMPORT.test(readFileSync(`${cwd}/${file}`, 'utf8'))
    )
    .sort();
}

function main() {
  const args = process.argv.slice(2);
  const coverage = args.includes('--coverage');
  const passThrough = args.filter((arg) => arg !== '--coverage');
  const files = nodeTestFiles();
  if (files.length === 0) {
    console.log('test-node: no test files on node:test yet');
    return 0;
  }
  console.log(`test-node: ${files.length} test files on node:test`);

  const coverageFlags = coverage
    ? [
        '--experimental-test-coverage',
        '--test-coverage-include=app/core/**',
        '--test-coverage-exclude=app/**/*.test*',
      ]
    : [];
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      'remix/node-tsx',
      '--import',
      './scripts/node-loader/register.mjs',
      '--experimental-test-module-mocks',
      '--disable-warning=ExperimentalWarning',
      '--test',
      '--test-force-exit',
      '--test-global-setup=app/test/global-setup.js',
      ...coverageFlags,
      ...passThrough,
      ...files,
    ],
    { cwd: ROOT, stdio: 'inherit' }
  );
  return result.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
