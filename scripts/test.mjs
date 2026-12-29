#!/usr/bin/env node
// scripts/test.mjs
// Runs the tests on Node's test runner (`node --test`): every `*.test.*` file
// of the app and the scripts, each in its own process, with `.jsx` compiled by
// `remix/node-tsx` and the `#/…` imports of installed themes and plugins
// resolved as for `npm start`, and a migrated database of its own
// (`app/test/database.js`).
//
// Usage: node scripts/test.mjs [--coverage] [path…] [node --test flags…]
//   (a flag that takes a value is written `--flag=value`)
//   path        only the test files under these files or directories
//   --coverage  coverage of `app/core`, with the 80 % thresholds

import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Where tests live. */
const TEST_GLOBS = [
  'app/**/*.test.js',
  'app/**/*.test.jsx',
  'app/**/*.test.server.js',
  'app/**/*.test.server.jsx',
  'scripts/**/*.test.mjs',
];

/**
 * Coverage counts `app/core` without its tests. Node checks include globs
 * before it skips the modules that `mock.module` replaces, so a mocked
 * module's coverage would land on the real file: everything else is excluded
 * instead.
 */
const COVERAGE_FLAGS = [
  '--experimental-test-coverage',
  '--test-coverage-exclude=app/**/*.test*',
  '--test-coverage-exclude=app/!(core)/**',
  '--test-coverage-exclude=app/*.*',
  '--test-coverage-exclude=scripts/**',
  '--test-coverage-exclude=db/**',
  '--test-coverage-exclude=*.*',
  '--test-coverage-lines=80',
  '--test-coverage-branches=80',
  '--test-coverage-functions=80',
];

/**
 * The test files, relative to the repository root. Installed themes and
 * plugins (`app/themes/<slug>/`, `app/plugins/<slug>/`) test themselves.
 *
 * @param {string[]} [paths] - only files under these
 * @param {string} [cwd]
 * @returns {string[]}
 */
export function testFiles(paths = [], cwd = ROOT) {
  const prefixes = paths.map((path) => path.replace(/^\.\//, ''));
  return globSync(TEST_GLOBS, {
    cwd,
    exclude: (path) =>
      path.includes('node_modules') ||
      /^app\/(themes|plugins)\/[^/]+\//.test(path),
  })
    .filter(
      (file) =>
        prefixes.length === 0 ||
        prefixes.some(
          (prefix) =>
            file === prefix ||
            file.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`)
        )
    )
    .sort();
}

/**
 * A run takes a minute or two. One that takes this long is stuck, which
 * `--test-timeout` does not catch when it is the runner itself that waits.
 */
const RUN_TIMEOUT_MS = 15 * 60 * 1000;

function main() {
  const args = process.argv.slice(2);
  const coverage = args.includes('--coverage');
  const paths = args.filter((arg) => !arg.startsWith('-'));
  const flags = args.filter(
    (arg) => arg.startsWith('-') && arg !== '--coverage'
  );
  const files = testFiles(paths);
  if (files.length === 0) {
    console.error(`test: no test files under ${paths.join(', ')}`);
    return 1;
  }

  const result = spawnSync(
    process.execPath,
    [
      '--import',
      'remix/node-tsx',
      '--import',
      './scripts/node-loader/register.mjs',
      // Each test file's process gets its own copy of the test database.
      '--import',
      './app/test/setup-database.js',
      '--experimental-test-module-mocks',
      '--disable-warning=ExperimentalWarning',
      '--test',
      '--test-global-setup=app/test/global-setup.js',
      ...(coverage ? COVERAGE_FLAGS : []),
      ...flags,
      ...files,
    ],
    {
      cwd: ROOT,
      stdio: 'inherit',
      timeout: flags.includes('--watch') ? undefined : RUN_TIMEOUT_MS,
      // The queue handles SIGTERM and waits for its jobs first.
      killSignal: 'SIGKILL',
    }
  );
  if (result.error?.code === 'ETIMEDOUT') {
    console.error(`test: stopped after ${RUN_TIMEOUT_MS / 60_000} minutes`);
  }
  return result.status ?? 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
