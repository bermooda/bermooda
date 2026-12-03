// Spike A — `node --import ./spikes/remix-v3/runtime/register.mjs server.mjs`
// Registers remix/node-tsx (JSX/TS transform) plus the Vite-compat hooks, and
// a runtime stand-in for `import.meta.glob`.

import { globSync } from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import 'remix/node-tsx';

register('./hooks.mjs', import.meta.url);

const ROOT = path.resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  '../../..'
);
const APP = path.join(ROOT, 'app');

/**
 * Runtime equivalent of Vite's `import.meta.glob` for the shapes `app/` uses.
 * Keys mimic Vite: `/app/...` for alias patterns, `./...` for relative ones.
 *
 * @param {string} parentUrl
 * @param {string} pattern
 * @param {{ eager?: boolean, import?: string }} [options]
 */
globalThis.__bermoodaGlob = async function bermoodaGlob(
  parentUrl,
  pattern,
  options = {}
) {
  const parentDir = path.dirname(fileURLToPath(parentUrl));
  const relative = !pattern.startsWith('#/');
  const cwd = relative ? parentDir : APP;
  const glob = relative ? pattern : pattern.slice(2);
  const files = globSync(glob, { cwd }).sort();

  /** @type {Record<string, unknown>} */
  const out = {};
  for (const file of files) {
    const abs = path.join(cwd, file);
    const key = relative
      ? `./${path.relative(parentDir, abs).split(path.sep).join('/')}`
      : `/app/${path.relative(APP, abs).split(path.sep).join('/')}`;
    const url = pathToFileURL(abs).href;
    const load = () =>
      (abs.endsWith('.json')
        ? import(url, { with: { type: 'json' } })
        : import(url)
      ).then((mod) => (options.import ? mod[options.import] : mod));
    out[key] = options.eager ? await load() : load;
  }
  return out;
};
