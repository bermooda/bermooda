#!/usr/bin/env node
// `npm run dev:server`: runs server.js in development and restarts it when a
// module Node loaded changes (app/core, app/libs, app/utils, app/emails,
// themes, plugins, server.js). Vite hot-updates the React Router side
// (routes, components) on its own, inside the running server.
//
// Next to it, the Tailwind CLI rebuilds build/styles/app.css (the stylesheet
// of Remix pages, see app/assets.server.js) as classes change.

import { spawn } from 'node:child_process';

import { run } from 'remix/node-hmr';

const tailwind = spawn(
  'npx',
  [
    'tailwindcss',
    '--input',
    'app/styles/app.css',
    '--output',
    'build/styles/app.css',
    '--watch=always',
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] }
);
process.on('exit', () => tailwind.kill());

run('./server.js', {
  env: { ...process.env, NODE_ENV: 'development' },
  nodeArgs: [
    // Vite resolves the shared React Router/React packages with the
    // `development` condition; Node must pick the same files.
    '--conditions=development',
    '--import',
    './scripts/node-loader/register.mjs',
  ],
  browserHmrChannel: false,
  watch: { ignore: ['**/node_modules/**', 'build/**'] },
});
