#!/usr/bin/env node
// Generates the Heroicons of the Remix UI kit (app/ui/public/icons/) from the
// SVG files of the `heroicons` package, under the Heroicons component names
// (`Bars3Icon`, …).
//
// It writes one module per set (24/outline, 24/solid, 20/solid). A module
// keeps the icons it already exports and adds those app/ and the installed
// themes and plugins import from the kit, plus any listed in EXTRA. The
// output imports nothing but app/ui/public/icons/create-icon.
//
//   npm run icons:generate          write the modules (then oxfmt formats them)
//   node scripts/generate-icons.mjs --check
//                                   compare against the committed modules

import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { NAV_GROUPS, QUICK_ACTIONS } from '../app/ui/admin/nav-config.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'app/ui/public/icons');
const HEROICONS = path.dirname(
  createRequire(import.meta.url).resolve('heroicons/package.json')
);

/** Heroicons sets, by directory in the `heroicons` package: the module each becomes. */
export const SETS = {
  '24/outline': { file: 'outline-24.js' },
  '24/solid': { file: 'solid-24.js' },
  '20/solid': { file: 'solid-20.js' },
};

/**
 * Icons to generate although nothing imports them from the kit yet, by set.
 *
 * @type {Record<string, string[]>}
 */
const EXTRA = {
  '24/outline': [
    // The admin nav and command palette name their icons.
    ...NAV_GROUPS.flatMap((group) => [
      group.icon,
      ...group.items.map((item) => item.icon),
    ]),
    ...QUICK_ACTIONS.map((item) => item.icon),
  ],
};

const IMPORT =
  /import\s*\{([^}]*)\}\s*from\s*['"][^'"]*\/icons\/(outline-24|solid-24|solid-20)(?:\.js)?['"]/g;
const EXPORT = /export const (\w+Icon) = createIcon\(/g;

/** Set by module file stem (`outline-24` → `24/outline`). */
const SET_BY_STEM = Object.fromEntries(
  Object.entries(SETS).map(([set, { file }]) => [
    file.replace(/\.js$/, ''),
    set,
  ])
);

/**
 * Collects the icon names each set needs: those the kit modules in `outDir`
 * export, those the files under `dirs` import from the kit, and EXTRA.
 *
 * @param {string[]} dirs directories to scan for .js/.jsx files
 * @param {string} [outDir] directory of the generated modules
 * @returns {Record<string, Set<string>>}
 */
export function collectIconNames(dirs, outDir = OUT_DIR) {
  /** @type {Record<string, Set<string>>} */
  const names = Object.fromEntries(
    Object.keys(SETS).map((set) => [set, new Set(EXTRA[set] ?? [])])
  );
  for (const [set, { file }] of Object.entries(SETS)) {
    let source = '';
    try {
      source = readFileSync(path.join(outDir, file), 'utf8');
    } catch {}
    for (const [, name] of source.matchAll(EXPORT)) names[set].add(name);
  }
  for (const dir of dirs) {
    for (const file of walk(dir)) {
      const source = readFileSync(file, 'utf8');
      for (const [, list, stem] of source.matchAll(IMPORT)) {
        for (const entry of list.split(',')) {
          const name = entry.trim().split(/\s+as\s+/)[0];
          if (name) names[SET_BY_STEM[stem]].add(name);
        }
      }
    }
  }
  return names;
}

/** @param {string} dir */
function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (/\.(js|jsx)$/.test(entry)) yield full;
  }
}

/**
 * The key both a component name and an SVG file name reduce to:
 * `Square3Stack3DIcon` and `square-3-stack-3d.svg` → `square3stack3d`.
 *
 * @param {string} name
 */
function iconKey(name) {
  return name
    .replace(/Icon$|\.svg$/, '')
    .replaceAll('-', '')
    .toLowerCase();
}

/** @type {Map<string, Map<string, string>>} */
const filesBySet = new Map();

/**
 * The SVG file of one icon in the `heroicons` package.
 *
 * @param {string} set e.g. `24/outline`
 * @param {string} name e.g. `Bars3Icon`
 */
export function iconFile(set, name) {
  if (!filesBySet.has(set)) {
    const dir = path.join(HEROICONS, set);
    filesBySet.set(
      set,
      new Map(
        readdirSync(dir).map((file) => [iconKey(file), path.join(dir, file)])
      )
    );
  }
  const file = filesBySet.get(set).get(iconKey(name));
  if (!file) throw new Error(`heroicons/${set} has no ${name}`);
  return file;
}

/**
 * Splits one Heroicons SVG into its `<svg>` attributes and its inner markup,
 * with explicit closing tags (`<path …></path>`) as the kit stores it.
 *
 * @param {string} svg
 * @returns {{ attrs: Record<string, string>, body: string }}
 */
export function parseSvg(svg) {
  const [, open, inner] = svg.trim().match(/^<svg([^>]*)>([\s\S]*)<\/svg>$/);
  const attrs = Object.fromEntries(
    [...open.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]])
  );
  const body = inner
    .trim()
    .split(/>\s+</)
    .join('><')
    .replace(/<(\w+)([^>]*?)\s*\/>/g, '<$1$2></$1>');
  return { attrs, body };
}

/**
 * The source of one set's module, before formatting.
 *
 * @param {string} set e.g. `24/outline`
 * @param {Iterable<string>} names
 */
export function renderSetModule(set, names) {
  const sorted = [...names].sort();
  const icons = sorted.map((name) => [
    name,
    parseSvg(readFileSync(iconFile(set, name), 'utf8')),
  ]);
  const [, first] = icons[0];
  const attrs = JSON.stringify(first.attrs);
  for (const [name, icon] of icons) {
    if (JSON.stringify(icon.attrs) !== attrs) {
      throw new Error(`${name} has other <svg> attributes than its set`);
    }
  }

  const lines = [
    `// GENERATED by scripts/generate-icons.mjs from heroicons/${set}: do not edit.`,
    `// Run \`npm run icons:generate\` after importing a new icon.`,
    '',
    "import { createIcon } from './create-icon.jsx';",
    '',
    `const SVG = ${attrs};`,
    '',
  ];
  for (const [name, icon] of icons) {
    lines.push(
      `export const ${name} = createIcon('${name}', SVG, ${JSON.stringify(icon.body)});`
    );
  }
  return lines.join('\n') + '\n';
}

/** @param {string} outDir */
function write(outDir) {
  const names = collectIconNames([path.join(ROOT, 'app')]);
  for (const [set, { file }] of Object.entries(SETS)) {
    writeFileSync(path.join(outDir, file), renderSetModule(set, names[set]));
    console.log(`${file}: ${names[set].size} icons`);
  }
}

/**
 * Generates into a temporary directory, formats it like the repository and
 * compares it with the committed modules. Exits 1 on a difference.
 */
function check() {
  const dir = mkdtempSync(path.join(tmpdir(), 'bermooda-icons-'));
  try {
    write(dir);
    execFileSync(
      path.join(ROOT, 'node_modules/.bin/oxfmt'),
      ['--config', path.join(ROOT, '.oxfmtrc.json'), dir],
      { stdio: 'ignore' }
    );
    const stale = Object.values(SETS)
      .map(({ file }) => file)
      .filter(
        (file) =>
          readFileSync(path.join(dir, file), 'utf8') !==
          readFileSync(path.join(OUT_DIR, file), 'utf8')
      );
    if (stale.length) {
      console.error(
        `out of date: ${stale.join(', ')} (run npm run icons:generate)`
      );
      process.exitCode = 1;
    } else {
      console.log('icons are up to date');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  if (process.argv.includes('--check')) check();
  else write(OUT_DIR);
}
