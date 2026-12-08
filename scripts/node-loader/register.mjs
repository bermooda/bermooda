// Lets Node run the shop's `app/` source and its installed extensions:
//   node --import ./scripts/node-loader/register.mjs server.js
//
// `remix/node-tsx` transforms JSX (the runtime the nearest `tsconfig.json`
// names), and `./hooks.mjs` resolves the imports themes and plugins are
// written with. Hooks registered later run first, so ours see node-tsx's
// output.

import { registerHooks } from 'node:module';

import 'remix/node-tsx';

import { load, resolve } from './hooks.mjs';

registerHooks({ resolve, load });
