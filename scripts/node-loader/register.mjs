// Lets Node run the shop's `app/` source: `node --import ./scripts/node-loader/register.mjs server.js`.
//
// `remix/node-tsx` transforms JSX (React's automatic runtime where no
// `tsconfig.json` sets `jsxImportSource`), and `./hooks.mjs` adds the Vite
// resolution features `app/` still uses. Hooks registered later run first, so
// ours see node-tsx's output.

import { register } from 'node:module';
import { fileURLToPath } from 'node:url';

import 'remix/node-tsx';

register('./hooks.mjs', import.meta.url, {
  data: { appDir: fileURLToPath(new URL('../../app/', import.meta.url)) },
});
