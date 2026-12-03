#!/usr/bin/env node
/**
 * Admin visual baseline — the "design is frozen" gate for the Remix v3
 * migration (docs/superpowers/plans/2026-12-03-remix-v3-migration.md).
 *
 * Captures every admin page (light + dark, desktop + mobile) from a running
 * shop, and compares two captures pixel by pixel.
 *
 * Usage:
 *   npm run seed
 *   npx react-router dev --port 3000   # or any running bermooda server
 *   node scripts/admin-visual-baseline.mjs capture [--out artifacts/admin-visual/baseline]
 *        [--base http://localhost:3000] [--only products,orders] [--viewports desktop,mobile]
 *        [--modes light,dark]
 *   node scripts/admin-visual-baseline.mjs compare <baselineDir> <candidateDir>
 *        [--threshold 0.001]
 *
 * Routes come from app/routes.js. Static admin paths are visited directly;
 * dynamic ones (`:id`, …) use the first matching link found while crawling the
 * static pages, so detail screens are covered without hand-maintained IDs.
 *
 * `compare` exits 1 when any page differs by more than `--threshold` (share of
 * pixels, default 0.1 %) or is missing, and writes diff images plus
 * report.json next to the candidate.
 *
 * Playwright is not a project dependency. Use a globally installed copy
 * (resolved through NODE_PATH) or `npx playwright install chromium`.
 */
import { execSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const MODES = ['light', 'dark'];

/** Admin paths that mutate state, download files, or end the session. */
const SKIP = [
  /^\/admin\/auth\//,
  /^\/admin\/logout$/,
  /^\/admin\/login$/,
  /^\/admin\/forgot-password$/,
  /^\/admin\/reset-password$/,
  /^\/admin\/verify-2fa$/,
  /\/(export|download|delete|documents|invoice|packing-slip)(\/|$)/,
];

/**
 * Regions whose content legitimately changes between runs (wall-clock time).
 * Masked in both captures so they never count as a design change.
 */
const MASKS = ['time', '[data-relative-time]'];

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

/** @param {string[]} argv */
function parseArgs(argv) {
  const [command, ...rest] = argv;
  /** @type {Record<string, string>} */
  const flags = {};
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) {
      flags[rest[i].slice(2)] = rest[i + 1];
      i++;
    } else {
      positional.push(rest[i]);
    }
  }
  return { command, flags, positional };
}

// ---------------------------------------------------------------------------
// Route discovery
// ---------------------------------------------------------------------------

/**
 * Flattens app/routes.js into URL patterns under /admin.
 *
 * @returns {Promise<string[]>}
 */
export async function adminRoutePatterns() {
  const { default: config } = await import(path.join(ROOT, 'app/routes.js'));
  /** @type {string[]} */
  const out = [];
  /**
   * @param {any[]} entries
   * @param {string} parent
   */
  const walk = (entries, parent) => {
    for (const entry of entries) {
      const own = entry.index ? '' : (entry.path ?? '');
      const full = [parent, own].filter(Boolean).join('/');
      if ((entry.path != null || entry.index) && full.startsWith('admin')) {
        out.push(`/${full}`.replace(/\/$/, ''));
      }
      if (entry.children) walk(entry.children, full);
    }
  };
  walk(config, '');
  return [...new Set(out)].filter((p) => !SKIP.some((re) => re.test(p)));
}

/** @param {string} pattern */
export function patternToRegExp(pattern) {
  const body = pattern
    .split('/')
    .map((seg) =>
      seg === '*'
        ? '.+'
        : seg.startsWith(':')
          ? '[^/?#]+'
          : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    )
    .join('/');
  return new RegExp(`^${body}$`);
}

/** @param {string} urlPath */
function slugFor(urlPath) {
  return urlPath.replace(/^\/admin\/?/, '').replace(/[/:]+/g, '__') || 'index';
}

// ---------------------------------------------------------------------------
// Capture
// ---------------------------------------------------------------------------

/**
 * @param {import('playwright').Page} page
 * @param {string} base
 */
async function login(page, base) {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@bermooda.dev';
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'changeme123!';
  await page.goto(`${base}/admin/login`);
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/admin\/(dashboard|verify-2fa)/, { timeout: 30000 });
  if (page.url().includes('/admin/verify-2fa')) {
    const otp = execSync(
      `sqlite3 prisma/dev.db "SELECT value FROM Verification WHERE identifier LIKE '2fa-otp-%' ORDER BY createdAt DESC LIMIT 1;"`,
      { cwd: ROOT, encoding: 'utf8' }
    )
      .trim()
      .split(':')[0];
    await page.locator('#otp-0').fill(otp);
    await page.locator('button[type="submit"]').first().click();
    await page.waitForURL(/\/admin\/dashboard/, { timeout: 15000 });
  }
}

/**
 * Visits static pages to resolve one concrete URL per dynamic pattern.
 *
 * @param {import('playwright').Page} page
 * @param {string} base
 * @param {string[]} patterns
 * @returns {Promise<string[]>}
 */
async function resolveUrls(page, base, patterns) {
  const statics = patterns.filter((p) => !p.includes(':') && !p.includes('*'));
  const dynamics = patterns.filter((p) => p.includes(':') || p.includes('*'));
  /** @type {Set<string>} */
  const seen = new Set();
  for (const p of statics) {
    const res = await page.goto(base + p, { waitUntil: 'networkidle' });
    if (!res?.headers()['content-type']?.includes('text/html')) continue;
    const hrefs = await page.$$eval('a[href^="/admin"]', (as) =>
      as.map((a) => a.getAttribute('href').split(/[?#]/)[0])
    );
    for (const href of hrefs) seen.add(href);
  }
  const sorted = [...seen].sort();
  /** @type {string[]} */
  const resolved = [...statics];
  /** @type {Map<string, string>} list path → detail URL reached by clicking a row */
  const clicked = new Map();
  for (const pattern of [...dynamics].sort((a, b) => a.length - b.length)) {
    const re = patternToRegExp(pattern);
    // `/admin/products/new` also matches `/admin/products/:id`; static routes never count.
    let hit = sorted.find((href) => re.test(href) && !statics.includes(href));
    if (!hit) hit = await resolveByRowClick(page, base, pattern, clicked);
    if (hit) resolved.push(hit);
    else console.warn(`  no link found for ${pattern} (skipped)`);
  }
  return [...new Set(resolved)].sort();
}

/**
 * Many admin lists navigate from `tr[role="link"]` click handlers instead of
 * anchors. Click the first row of the parent list, then rebuild the pattern
 * with the params of the page it lands on (`/products/:id/merchandising` →
 * `/products/<first id>/merchandising`).
 *
 * @param {import('playwright').Page} page
 * @param {string} base
 * @param {string} pattern
 * @param {Map<string, string>} clicked
 * @returns {Promise<string | null>}
 */
async function resolveByRowClick(page, base, pattern, clicked) {
  const segments = pattern.split('/');
  const firstDynamic = segments.findIndex(
    (s) => s.startsWith(':') || s === '*'
  );
  if (firstDynamic < 0 || segments[firstDynamic] === '*') return null;
  const listPath = segments.slice(0, firstDynamic).join('/');
  let detail = clicked.get(listPath);
  if (!detail) {
    await page.goto(base + listPath, { waitUntil: 'networkidle' });
    const row = page
      .locator('tr[role="link"], [role="link"][tabindex]')
      .first();
    if (!(await row.isVisible().catch(() => false))) return null;
    await Promise.all([
      page.waitForURL((u) => u.pathname !== listPath, { timeout: 10000 }),
      row.click(),
    ]);
    detail = new URL(page.url()).pathname;
    clicked.set(listPath, detail);
  }
  const value = detail.split('/')[firstDynamic];
  if (!value) return null;
  const candidate = segments
    .map((s, i) => (i === firstDynamic ? value : s))
    .join('/');
  return candidate.includes(':') ? null : candidate;
}

/** @param {Record<string, string>} flags */
async function capture(flags) {
  const { chromium } = require('playwright');
  const base = (
    flags.base ??
    process.env.ADMIN_VISUAL_BASE ??
    'http://localhost:3000'
  ).replace(/\/$/, '');
  const out = path.resolve(
    ROOT,
    flags.out ?? 'artifacts/admin-visual/baseline'
  );
  const viewports = (flags.viewports ?? 'desktop,mobile').split(',');
  const modes = (flags.modes ?? MODES.join(',')).split(',');
  const only = flags.only?.split(',');

  let patterns = await adminRoutePatterns();
  if (only) patterns = patterns.filter((p) => only.some((o) => p.includes(o)));

  const browser = await chromium.launch();
  const setup = await browser.newContext({ viewport: VIEWPORTS.desktop });
  const setupPage = await setup.newPage();
  await login(setupPage, base);
  const urls = await resolveUrls(setupPage, base, patterns);
  const storageState = await setup.storageState();
  await setup.close();

  /** @type {Array<{ url: string, file: string, status: number }>} */
  const manifest = [];
  for (const vp of viewports) {
    for (const mode of modes) {
      const dir = path.join(out, `${vp}-${mode}`);
      await mkdir(dir, { recursive: true });
      const context = await browser.newContext({
        viewport: VIEWPORTS[vp],
        storageState,
        colorScheme: mode,
        reducedMotion: 'reduce',
      });
      await context.addCookies([{ name: 'theme', value: mode, url: base }]);
      await context.addInitScript(
        (m) => localStorage.setItem('theme', m),
        mode
      );
      const page = await context.newPage();
      for (const url of urls) {
        const res = await page
          .goto(base + url, { waitUntil: 'networkidle' })
          .catch((err) => {
            console.warn(`  ${url}: ${err.message.split('\n')[0]} (skipped)`);
            return null;
          });
        if (!res?.headers()['content-type']?.includes('text/html')) continue;
        await page.evaluate(() => document.fonts.ready);
        const file = path.join(`${vp}-${mode}`, `${slugFor(url)}.png`);
        await page.screenshot({
          path: path.join(out, file),
          fullPage: true,
          animations: 'disabled',
          caret: 'hide',
          mask: MASKS.map((s) => page.locator(s)),
          maskColor: '#ff00ff',
        });
        manifest.push({ url, file, status: res?.status() ?? 0 });
      }
      await context.close();
      console.log(`  ${vp}-${mode}: done`);
    }
  }
  await browser.close();
  await writeFile(
    path.join(out, 'manifest.json'),
    JSON.stringify({ base, urls, manifest }, null, 2)
  );
  console.log(
    `Captured ${manifest.length} screenshots → ${path.relative(ROOT, out)}`
  );
}

// ---------------------------------------------------------------------------
// Compare
// ---------------------------------------------------------------------------

/**
 * Pixel diff of two PNGs. Size changes count every non-overlapping pixel.
 *
 * @param {string} a
 * @param {string} b
 * @param {string} diffPath
 * @returns {Promise<{ ratio: number, changed: number, total: number, sizeChanged: boolean }>}
 */
export async function diffPng(a, b, diffPath) {
  const [ia, ib] = await Promise.all([
    sharp(a).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
  ]);
  const width = Math.max(ia.info.width, ib.info.width);
  const height = Math.max(ia.info.height, ib.info.height);
  const out = Buffer.alloc(width * height * 4);
  let changed = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      const inA = x < ia.info.width && y < ia.info.height;
      const inB = x < ib.info.width && y < ib.info.height;
      const pa = inA ? (y * ia.info.width + x) * 4 : -1;
      const pb = inB ? (y * ib.info.width + x) * 4 : -1;
      // Per-channel tolerance of 8/255 absorbs antialiasing noise only.
      const same =
        inA &&
        inB &&
        Math.abs(ia.data[pa] - ib.data[pb]) <= 8 &&
        Math.abs(ia.data[pa + 1] - ib.data[pb + 1]) <= 8 &&
        Math.abs(ia.data[pa + 2] - ib.data[pb + 2]) <= 8;
      if (same) {
        const g =
          ia.data[pa] * 0.3 + ia.data[pa + 1] * 0.59 + ia.data[pa + 2] * 0.11;
        out[o] = out[o + 1] = out[o + 2] = 255 - (255 - g) * 0.2;
        out[o + 3] = 255;
      } else {
        changed++;
        out[o] = 255;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 255;
      }
    }
  }
  if (changed > 0) {
    await sharp(out, { raw: { width, height, channels: 4 } })
      .png()
      .toFile(diffPath);
  }
  const sizeChanged =
    ia.info.width !== ib.info.width || ia.info.height !== ib.info.height;
  return {
    ratio: changed / (width * height),
    changed,
    total: width * height,
    sizeChanged,
  };
}

/**
 * @param {string[]} positional
 * @param {Record<string, string>} flags
 */
async function compare(positional, flags) {
  const [baseDir, candDir] = positional.map((p) => path.resolve(ROOT, p));
  if (!baseDir || !candDir)
    throw new Error('compare <baselineDir> <candidateDir>');
  const threshold = Number(flags.threshold ?? 0.001);
  const diffDir = path.join(candDir, '_diff');
  await mkdir(diffDir, { recursive: true });

  const baseManifest = JSON.parse(
    await readFile(path.join(baseDir, 'manifest.json'), 'utf8')
  );
  /** @type {Array<Record<string, unknown>>} */
  const results = [];
  for (const { url, file } of baseManifest.manifest) {
    const candidate = path.join(candDir, file);
    const diffPath = path.join(diffDir, file.replace(/\//g, '--'));
    try {
      const r = await diffPng(path.join(baseDir, file), candidate, diffPath);
      results.push({ url, file, ...r, pass: r.ratio <= threshold });
    } catch {
      results.push({ url, file, missing: true, pass: false });
    }
  }
  const candFiles = new Set(
    (await readdir(candDir, { recursive: true })).filter(
      (f) => f.endsWith('.png') && !f.startsWith('_diff')
    )
  );
  for (const f of candFiles) {
    if (!baseManifest.manifest.some((m) => m.file === f))
      results.push({ file: f, extra: true, pass: true });
  }

  const failed = results.filter((r) => !r.pass);
  await writeFile(
    path.join(candDir, 'report.json'),
    JSON.stringify({ threshold, failed: failed.length, results }, null, 2)
  );
  for (const r of failed) {
    console.log(
      `FAIL ${r.file} ${r.missing ? '(missing)' : `${(Number(r.ratio) * 100).toFixed(3)}% changed${r.sizeChanged ? ', size changed' : ''}`}`
    );
  }
  console.log(
    `${results.length - failed.length}/${results.length} screenshots within ${(threshold * 100).toFixed(2)}%`
  );
  if (failed.length) process.exitCode = 1;
}

// ---------------------------------------------------------------------------

if (import.meta.url === `file://${process.argv[1]}`) {
  const { command, flags, positional } = parseArgs(process.argv.slice(2));
  const run =
    command === 'capture'
      ? capture(flags)
      : command === 'compare'
        ? compare(positional, flags)
        : null;
  if (!run) {
    console.error(
      'Usage: admin-visual-baseline.mjs capture|compare …  (see file header)'
    );
    process.exit(2);
  }
  run.catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
