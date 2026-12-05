#!/usr/bin/env node
/**
 * Class-variant codemod for moving admin markup from Headless UI to
 * `@remix-run/ui` (migration plan §2.4): Headless UI styles state through
 * its own `data-*` attributes, `@remix-run/ui` through ARIA attributes and
 * `data-highlighted`, so the Tailwind variants in class strings are mapped
 * once instead of emulating Headless UI.
 *
 *   data-focus:     → data-[highlighted=true]:  (listbox options always set
 *                     `data-highlighted="true|false"`, menu items set "true")
 *   data-active:    → aria-expanded:            (menu and popover buttons)
 *   data-open:      → aria-expanded:
 *   data-selected:  → aria-selected:
 *   data-disabled:  → aria-disabled:
 *   data-checked:   → aria-checked:
 *   data-hover:     → hover:
 *
 * `group-` and `peer-` forms (`group-data-focus:`, `peer/name-data-open:`)
 * and stacked variants (`dark:data-focus:`) are mapped too. `data-closed:`
 * stays: the kit's Dialog sets it like Headless UI's Transition did.
 * Transition's other variants (`data-enter:`, `data-leave:`,
 * `data-transition:`) have no equivalent and are reported for manual work.
 *
 * Usage:
 *   node scripts/codemods/headless-variants.mjs <file|dir>… [--write]
 *
 * Without --write it lists what would change and exits 1 if anything would.
 */
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** @type {Record<string, string>} Headless UI state → its replacement variant */
export const VARIANTS = {
  focus: 'data-[highlighted=true]',
  active: 'aria-expanded',
  open: 'aria-expanded',
  selected: 'aria-selected',
  disabled: 'aria-disabled',
  checked: 'aria-checked',
  hover: 'hover',
};

/** Transition variants with no `@remix-run/ui` equivalent. */
export const UNMAPPED = ['enter', 'leave', 'transition'];

// A variant starts a class token or follows another variant (`dark:`).
const BOUNDARY = String.raw`(?<=^|[\s'"\`{(:,])`;
const PREFIX = String.raw`((?:group|peer)(?:\/[\w-]+)?-)?`;
const MAPPED_RE = new RegExp(
  `${BOUNDARY}${PREFIX}data-(${Object.keys(VARIANTS).join('|')}):`,
  'g'
);
const UNMAPPED_RE = new RegExp(
  `${BOUNDARY}${PREFIX}data-(${UNMAPPED.join('|')}):`,
  'g'
);

/**
 * Maps the Headless UI variants in `source` (a class string or a whole
 * module).
 *
 * @param {string} source
 * @returns {{ output: string, changes: number, unmapped: Array<{ line: number, variant: string }> }}
 */
export function mapVariants(source) {
  let changes = 0;
  const output = source.replace(MAPPED_RE, (_, prefix = '', state) => {
    changes++;
    return `${prefix}${VARIANTS[state]}:`;
  });
  /** @type {Array<{ line: number, variant: string }>} */
  const unmapped = [];
  for (const match of output.matchAll(UNMAPPED_RE)) {
    unmapped.push({
      line: output.slice(0, match.index).split('\n').length,
      variant: match[0],
    });
  }
  return { output, changes, unmapped };
}

/**
 * @param {string} target
 * @returns {AsyncGenerator<string>}
 */
async function* sourceFiles(target) {
  if (!(await stat(target)).isDirectory()) {
    yield target;
    return;
  }
  for (const entry of await readdir(target, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isFile() && /\.(jsx?|tsx?|mjs)$/.test(entry.name)) {
      yield path.join(entry.parentPath, entry.name);
    }
  }
}

async function main(argv) {
  const write = argv.includes('--write');
  const targets = argv.filter((arg) => arg !== '--write');
  if (targets.length === 0) {
    console.error('Usage: headless-variants.mjs <file|dir>… [--write]');
    process.exit(2);
  }
  let changed = 0;
  for (const target of targets) {
    for await (const file of sourceFiles(target)) {
      const source = await readFile(file, 'utf8');
      const { output, changes, unmapped } = mapVariants(source);
      for (const { line, variant } of unmapped) {
        console.warn(
          `${file}:${line}: ${variant} has no equivalent, map it by hand`
        );
      }
      if (changes === 0) continue;
      changed++;
      console.log(`${file}: ${changes} variant${changes === 1 ? '' : 's'}`);
      if (write) await writeFile(file, output);
    }
  }
  if (changed && !write) process.exitCode = 1;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main(process.argv.slice(2));
}
