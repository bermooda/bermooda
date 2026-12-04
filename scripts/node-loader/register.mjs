// Lets Node run the shop's `app/` source:
//   node --import ./scripts/node-loader/register.mjs server.js
//
// `remix/node-tsx` transforms JSX (React's automatic runtime where no
// `tsconfig.json` sets `jsxImportSource`), and `./hooks.mjs` adds the Vite
// resolution features `app/` still uses. Hooks registered later run first, so
// ours see node-tsx's output.

import { registerHooks } from 'node:module';

import 'remix/node-tsx';

import { load, resolve } from './hooks.mjs';

registerHooks({ resolve, load });
