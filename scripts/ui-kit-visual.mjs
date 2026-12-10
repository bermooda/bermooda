#!/usr/bin/env node
/**
 * UI kit visual tests: the Remix UI kit's fixture pages (/dev/ui, see
 * app/ui/fixtures) in a browser.
 *
 * Usage (against a development server, `npm run dev:server`):
 *   npm run visual:ui -- check     [--base http://localhost:3000]
 *   npm run visual:ui -- capture   [--out artifacts/ui-visual/baseline] [--base …]
 *   npm run visual:ui -- compare <baselineDir> <candidateDir> [--threshold 0.001]
 *
 * - `check` drives every primitive (keyboard menu, dialog Escape, combobox
 *   filtering, tab arrows, sortable reorder, toasts, the form islands, the
 *   editor form's validation round trip) and exits 1 on the first failure.
 * - `capture` screenshots every fixture and its open states (light + dark,
 *   desktop + mobile); `compare` diffs two captures like
 *   `npm run visual:admin`.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

import { diffPng } from './admin-visual-baseline.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const VIEWPORTS = {
  desktop: { width: 1100, height: 800 },
  mobile: { width: 390, height: 844 },
};
const MODES = ['light', 'dark'];

/**
 * @typedef {import('playwright').Page} Page
 * @typedef {{ name: string, path: string, act?: (page: Page) => Promise<void> }} Shot
 */

/** @type {Shot[]} */
export const SHOTS = [
  { name: 'index', path: '/dev/ui' },
  { name: 'buttons', path: '/dev/ui/buttons' },
  { name: 'icons', path: '/dev/ui/icons' },
  { name: 'controls', path: '/dev/ui/controls' },
  { name: 'dialog', path: '/dev/ui/dialog' },
  {
    name: 'dialog-open',
    path: '/dev/ui/dialog',
    act: async (page) => {
      await page.click('[data-demo="open-dialog"]');
      await dialogShown(page);
    },
  },
  {
    name: 'menu-open',
    path: '/dev/ui/menu',
    act: async (page) => {
      await page.focus('[data-demo="menu-button"]');
      await page.keyboard.press('ArrowDown');
      await popoverOpen(page);
    },
  },
  {
    name: 'popover-open',
    path: '/dev/ui/popover',
    act: async (page) => {
      await page.click('[data-demo="popover-button"]');
      await popoverOpen(page);
    },
  },
  {
    name: 'combobox-filtered',
    path: '/dev/ui/combobox',
    act: async (page) => {
      await page.fill('#demo-category', 'o');
      await popoverOpen(page);
      await page.keyboard.press('ArrowDown');
    },
  },
  {
    name: 'tabs',
    path: '/dev/ui/tabs',
    act: async (page) => {
      await page.getByRole('tab', { name: 'Shipping' }).click();
    },
  },
  {
    name: 'toast',
    path: '/dev/ui/toast',
    act: async (page) => {
      await page.click('[data-demo="toast-success"]');
      await page.click('[data-demo="toast-error"]');
      await toast(page, 'The slug is already taken.').waitFor();
    },
  },
  {
    name: 'sortable-grabbed',
    path: '/dev/ui/sortable',
    act: async (page) => {
      await page.focus('[data-sortable-grip="hero"]');
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowDown');
    },
  },
  { name: 'forms', path: '/dev/ui/forms' },
  {
    name: 'forms-confirm',
    path: '/dev/ui/forms',
    act: async (page) => {
      await page.click('[data-demo="confirm-submit"]');
      await dialogShown(page);
    },
  },
  { name: 'editor-form', path: '/dev/ui/editor-form' },
  { name: 'editor-form-errors', path: '/dev/ui/editor-form?state=errors' },
  { name: 'editor-form-pending', path: '/dev/ui/editor-form?state=pending' },
  {
    name: 'editor-form-de',
    path: '/dev/ui/editor-form',
    act: async (page) => {
      await page.getByRole('tab', { name: 'DE' }).click();
    },
  },
];

/**
 * @param {Page} page
 * @param {string} url
 */
async function open(page, url) {
  const res = await page.goto(url);
  if (!res || res.status() >= 400) {
    throw new Error(`${url}: HTTP ${res?.status()}`);
  }
  await page.waitForSelector('html[data-hydrated]');
  await page.evaluate(() => document.fonts.ready);
  return res;
}

/** An open dialog: @remix-run/ui keeps `data-open` until it has left. */
const DIALOG = '[role="dialog"][data-open]';

/**
 * Waits until a dialog is open and its enter transition has finished.
 *
 * @param {Page} page
 */
async function dialogShown(page) {
  await page.waitForSelector(DIALOG);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running')
  );
}

/**
 * Waits until a popover (menu, popover, listbox) is shown, or none is.
 * @remix-run/ui marks a shown one `data-popover data-open`.
 *
 * @param {Page} page
 * @param {boolean} [shown]
 */
async function popoverOpen(page, shown = true) {
  await page
    .waitForFunction(
      (want) =>
        (document.querySelector('[data-popover][data-open]') !== null) === want,
      shown
    )
    .catch(() => {
      throw new Error(`no popover ${shown ? 'opened' : 'closed'}`);
    });
}

/**
 * A toast by its text (the live region repeats it).
 *
 * @param {Page} page
 * @param {string} text
 */
function toast(page, text) {
  return page.locator('section article').getByText(text, { exact: true });
}

/** @param {Record<string, string | undefined>} flags */
function baseUrl(flags) {
  return (
    flags.base ??
    process.env.UI_VISUAL_BASE ??
    'http://localhost:3000'
  ).replace(/\/$/, '');
}

// ---------------------------------------------------------------------------
// Capture and compare
// ---------------------------------------------------------------------------

/** @param {Record<string, string | undefined>} flags */
async function capture(flags) {
  const { chromium } = require('playwright');
  const base = baseUrl(flags);
  const out = path.resolve(ROOT, flags.out ?? 'artifacts/ui-visual/baseline');
  const browser = await chromium.launch();
  /** @type {Array<{ url: string, file: string }>} */
  const manifest = [];
  for (const vp of (flags.viewports ?? 'desktop,mobile').split(',')) {
    for (const mode of (flags.modes ?? MODES.join(',')).split(',')) {
      const dir = `${vp}-${mode}`;
      await mkdir(path.join(out, dir), { recursive: true });
      const context = await browser.newContext({
        viewport: VIEWPORTS[vp],
        colorScheme: mode,
        reducedMotion: 'reduce',
      });
      await context.addCookies([{ name: 'theme', value: mode, url: base }]);
      const page = await context.newPage();
      for (const shot of SHOTS) {
        await open(page, base + shot.path);
        await shot.act?.(page);
        const file = path.join(dir, `${shot.name}.png`);
        await page.screenshot({
          path: path.join(out, file),
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
        });
        manifest.push({ url: shot.path, file });
      }
      await context.close();
      console.log(`  ${dir}: done`);
    }
  }
  await browser.close();
  await writeFile(
    path.join(out, 'manifest.json'),
    JSON.stringify({ base, manifest }, null, 2)
  );
  console.log(
    `Captured ${manifest.length} screenshots → ${path.relative(ROOT, out)}`
  );
}

/**
 * @param {string[]} positional
 * @param {Record<string, string | undefined>} flags
 */
async function compare(positional, flags) {
  const [baseDir, candDir] = positional.map((p) => path.resolve(ROOT, p));
  if (!baseDir || !candDir) {
    throw new Error('compare <baselineDir> <candidateDir>');
  }
  const threshold = Number(flags.threshold ?? 0.001);
  const diffDir = path.join(candDir, '_diff');
  await mkdir(diffDir, { recursive: true });
  const { manifest } = JSON.parse(
    await readFile(path.join(baseDir, 'manifest.json'), 'utf8')
  );
  let failed = 0;
  for (const { file } of manifest) {
    const r = await diffPng(
      path.join(baseDir, file),
      path.join(candDir, file),
      path.join(diffDir, file.replace(/\//g, '--'))
    ).catch(() => null);
    if (!r || r.ratio > threshold) {
      failed++;
      console.log(
        `FAIL ${file} ${r ? `${(r.ratio * 100).toFixed(3)}% changed` : '(missing)'}`
      );
    }
  }
  console.log(
    `${manifest.length - failed}/${manifest.length} screenshots within ${(threshold * 100).toFixed(2)}%`
  );
  if (failed) process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Behavior checks
// ---------------------------------------------------------------------------

/**
 * @param {unknown} actual
 * @param {unknown} expected
 * @param {string} what
 */
function expectEqual(actual, expected, what) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`
    );
  }
}

/** @type {Array<[string, (page: Page, base: string) => Promise<void>]>} */
const CHECKS = [
  [
    'menu: keyboard opens, skips the disabled item, selects and follows links',
    async (page, base) => {
      await open(page, `${base}/dev/ui/menu`);
      const button = page.locator('[data-demo="menu-button"]');
      await button.focus();
      await page.keyboard.press('ArrowDown');
      await popoverOpen(page);
      expectEqual(await button.getAttribute('aria-expanded'), 'true', 'open');
      await page.keyboard.press('Enter');
      await popoverOpen(page, false);
      expectEqual(
        await page.locator('[data-demo="menu-selected"]').textContent(),
        'color-mode',
        'selected item'
      );
      // Focus returns to the button once the menu has closed.
      await page.waitForFunction(
        () =>
          document.activeElement?.getAttribute('data-demo') === 'menu-button'
      );
      // End moves to the last enabled item (Security, not Log out).
      await page.keyboard.press('ArrowDown');
      await popoverOpen(page);
      await page.keyboard.press('End');
      expectEqual(
        await page.evaluate(() => document.activeElement?.textContent),
        'Security',
        'End skips the disabled item'
      );
      await Promise.all([
        page.waitForURL(/visited=security/),
        page.keyboard.press('Enter'),
      ]);
      await page.waitForSelector('[data-demo="menu-visited"]');
    },
  ],
  [
    'dialog: opens modal, Escape closes and returns focus',
    async (page, base) => {
      await open(page, `${base}/dev/ui/dialog`);
      await page.click('[data-demo="open-dialog"]');
      await page.waitForSelector(DIALOG);
      await page.keyboard.press('Escape');
      await page.waitForSelector(DIALOG, { state: 'detached' });
      expectEqual(
        await page.evaluate(() =>
          document.activeElement?.getAttribute('data-demo')
        ),
        'open-dialog',
        'focus after close'
      );
    },
  ],
  [
    'popover: toggles, Escape closes',
    async (page, base) => {
      await open(page, `${base}/dev/ui/popover`);
      await page.click('[data-demo="popover-button"]');
      await popoverOpen(page);
      await page.keyboard.press('Escape');
      await popoverOpen(page, false);
    },
  ],
  [
    'combobox: shows the label, filters, commits the value',
    async (page, base) => {
      await open(page, `${base}/dev/ui/combobox`);
      const input = page.locator('#demo-category');
      const hidden = page.locator('input[type="hidden"][name="category"]');
      expectEqual(await input.inputValue(), 'Knitwear', 'initial text');
      await input.focus();
      await page.keyboard.press('Tab');
      expectEqual(await hidden.inputValue(), 'knitwear', 'value after blur');
      await input.fill('out');
      expectEqual(
        await page.locator('[role="option"]:not([hidden])').count(),
        1,
        'filtered options'
      );
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await popoverOpen(page, false);
      await page.waitForFunction(
        () => document.querySelector('#demo-category')?.value === 'Outerwear'
      );
      expectEqual(
        await page.locator('[data-demo="combobox-value"]').textContent(),
        'outerwear',
        'change event'
      );
      expectEqual(await hidden.inputValue(), 'outerwear', 'posted value');
    },
  ],
  [
    'tabs: arrows move between enabled tabs and switch panels',
    async (page, base) => {
      await open(page, `${base}/dev/ui/tabs`);
      await page.getByRole('tab', { name: 'General' }).focus();
      await page.keyboard.press('ArrowRight');
      expectEqual(
        await page
          .getByRole('tab', { name: 'Shipping' })
          .getAttribute('aria-selected'),
        'true',
        'Shipping selected'
      );
      await page.getByText('Shipping settings.').waitFor();
      await page.keyboard.press('ArrowRight');
      expectEqual(
        await page
          .getByRole('tab', { name: 'General' })
          .getAttribute('aria-selected'),
        'true',
        'wrapped past the disabled tab'
      );
    },
  ],
  [
    'sortable: keyboard reorder is announced and posted',
    async (page, base) => {
      await open(page, `${base}/dev/ui/sortable`);
      await page.focus('[data-sortable-grip="hero"]');
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Space');
      expectEqual(
        await page.locator('[aria-live]').textContent(),
        'Hero banner dropped at position 3 of 4',
        'announcement'
      );
      // Escape restores the order from before the move.
      await page.focus('[data-sortable-grip="newsletter"]');
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Escape');
      await Promise.all([
        page.waitForURL(/order=/),
        page.getByRole('button', { name: 'Save order' }).click(),
      ]);
      expectEqual(
        await page.locator('[data-demo="sortable-saved"]').textContent(),
        'featured,collections,hero,newsletter',
        'posted order'
      );
    },
  ],
  [
    'toast: shows, dismisses, and takes toasts from the server',
    async (page, base) => {
      await open(page, `${base}/dev/ui/toast`);
      await page.click('[data-demo="toast-success"]');
      await toast(page, 'Product saved').waitFor();
      await page.click('section article button[aria-label="Dismiss"]');
      await toast(page, 'Product saved').waitFor({ state: 'detached' });
      await open(page, `${base}/dev/ui/toast?server`);
      await toast(page, 'Shown by the server').waitFor();
    },
  ],
  [
    'ConfirmForm: cancel keeps the page, confirm submits',
    async (page, base) => {
      await open(page, `${base}/dev/ui/forms`);
      await page.click('[data-demo="confirm-submit"]');
      await page.waitForSelector(DIALOG);
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.waitForSelector(DIALOG, { state: 'detached' });
      expectEqual(new URL(page.url()).search, '', 'no submission');
      await page.click('[data-demo="confirm-submit"]');
      await page.waitForSelector(DIALOG);
      await Promise.all([
        page.waitForURL(/done=delete/),
        page.locator(DIALOG).getByRole('button', { name: 'Delete' }).click(),
      ]);
      await page.waitForSelector('[data-demo="confirm-done"]');
    },
  ],
  [
    'FetcherForm: error toast, pending button, success toast and reload',
    async (page, base) => {
      await open(page, `${base}/dev/ui/forms`);
      const count = page.locator('[data-demo="fetcher-count"]');
      const before = Number((await count.textContent()).match(/\d+/)[0]);
      const add = page.getByRole('button', { name: 'Add' });
      await add.click();
      await toast(page, 'Enter a note.').waitFor();
      await page.fill('#note', 'Restock linen');
      await add.click();
      await page.waitForSelector('form button[aria-busy="true"]');
      await toast(page, 'Added “Restock linen”.').waitFor();
      await page.waitForSelector('form button[aria-busy="true"]', {
        state: 'detached',
      });
      expectEqual(await page.inputValue('#note'), '', 'reset');
      await page.waitForFunction(
        (n) =>
          document
            .querySelector('[data-demo="fetcher-count"]')
            ?.textContent?.includes(String(n)),
        before + 1
      );
      expectEqual(new URL(page.url()).pathname, '/dev/ui/forms', 'stayed');
    },
  ],
  [
    'editor form: tabs keep fields, invalid post re-renders errors, valid post saves',
    async (page, base) => {
      await open(page, `${base}/dev/ui/editor-form`);
      await page.getByRole('tab', { name: 'DE' }).click();
      expectEqual(await page.inputValue('#title-de'), 'Leinenhemd', 'de');
      await page.getByRole('tab', { name: 'EN' }).click();
      await page.fill('#title-en', '');
      await page.fill('#price', '4x');
      const save = page.getByRole('button', { name: 'Save' });
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === 'POST' && r.url().includes('editor')
        ),
        save.click(),
      ]);
      expectEqual(response.status(), 400, 'invalid status');
      // A client navigation: the runtime swaps the document in place.
      await page.getByText('Enter a title.').waitFor();
      await page.getByText('Enter a price like 45.00.').waitFor();
      expectEqual(await page.inputValue('#price'), '4x', 'kept value');
      expectEqual(await page.inputValue('#title-de'), 'Leinenhemd', 'kept de');
      await page.fill('#title-en', 'Linen shirt');
      await page.fill('#price', '49.00');
      await Promise.all([page.waitForURL(/saved/), save.click()]);
      await page.waitForSelector('[data-demo="saved"]');
    },
  ],
];

/** @param {Record<string, string | undefined>} flags */
async function check(flags) {
  const { chromium } = require('playwright');
  const base = baseUrl(flags);
  const browser = await chromium.launch();
  let failed = 0;
  for (const [name, run] of CHECKS) {
    const context = await browser.newContext({ viewport: VIEWPORTS.desktop });
    const page = await context.newPage();
    /** @type {string[]} */
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.setDefaultTimeout(5000);
    try {
      await run(page, base);
      const unexpected = errors.filter(
        // The invalid editor-form post answers 400 on purpose.
        (e) => !e.includes('status of 400')
      );
      if (unexpected.length) throw new Error(unexpected.join('\n'));
      console.log(`ok   ${name}`);
    } catch (error) {
      failed++;
      console.log(
        `FAIL ${name}\n     ${String(error.message).split('\n').slice(0, 6).join('\n     ')}`
      );
    }
    await context.close();
  }
  await browser.close();
  console.log(`${CHECKS.length - failed}/${CHECKS.length} checks passed`);
  if (failed) process.exitCode = 1;
}

// ---------------------------------------------------------------------------

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { values: flags, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      out: { type: 'string' },
      viewports: { type: 'string' },
      modes: { type: 'string' },
      threshold: { type: 'string' },
    },
  });
  const [command, ...positional] = positionals;
  const commands = {
    capture: () => capture(flags),
    compare: () => compare(positional, flags),
    check: () => check(flags),
  };
  if (!commands[command]) {
    console.error(
      'Usage: ui-kit-visual.mjs check|capture|compare …  (see file header)'
    );
    process.exit(2);
  }
  commands[command]().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
