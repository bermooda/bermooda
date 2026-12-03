// Spike C — pixel-compare React admin (:3000) and Remix spike (:4402) for the
// dashboard, in static and interactive states.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { diffPng } from '../../../scripts/admin-visual-baseline.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const REACT = 'http://localhost:3000';
const REMIX = 'http://localhost:4402';
const OUT = path.resolve(import.meta.dirname, '../../../artifacts/spike-c');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const login = await browser.newContext();
const lp = await login.newPage();
await lp.goto(`${REACT}/admin/login`);
await lp.locator('#email').fill('admin@bermooda.dev');
await lp.locator('#password').fill('changeme123!');
await lp.locator('button[type="submit"]').click();
await lp.waitForURL(/dashboard/);
const storageState = await login.storageState();
await login.close();

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
const STATES = {
  'static': { viewports: ['desktop', 'mobile'], async act() {} },
  'menu-open': {
    viewports: ['desktop'],
    async act(page) {
      await page
        .locator(
          '.md\\:flex [aria-haspopup="menu"], .md\\:flex button[id^="headlessui-menu-button"]'
        )
        .first()
        .click();
      await page.waitForTimeout(400);
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(200);
    },
  },
  'group-expanded': {
    viewports: ['desktop'],
    async act(page) {
      await page
        .locator(
          '.md\\:flex button[aria-controls^="nav-group-admin.nav.groups.catalog"], .md\\:flex button[aria-controls*="catalog"]'
        )
        .first()
        .click();
      await page.waitForTimeout(200);
    },
  },
  'drawer-open': {
    viewports: ['mobile'],
    async act(page) {
      await page.locator('main button[aria-label]').first().click();
      await page.waitForTimeout(500);
    },
  },
};

const results = [];
for (const mode of ['light', 'dark']) {
  for (const [state, spec] of Object.entries(STATES)) {
    for (const vp of spec.viewports) {
      const shots = {};
      for (const [name, base] of [
        ['react', REACT],
        ['remix', REMIX],
      ]) {
        const ctx = await browser.newContext({
          viewport: VIEWPORTS[vp],
          storageState,
          colorScheme: mode,
          reducedMotion: 'reduce',
        });
        await ctx.addCookies([{ name: 'theme', value: mode, url: base }]);
        await ctx.addInitScript((m) => localStorage.setItem('theme', m), mode);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        page.on(
          'console',
          (m) => m.type() === 'error' && errors.push(m.text())
        );
        await page.goto(`${base}/admin/dashboard`, {
          waitUntil: 'networkidle',
        });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        await spec.act(page);
        const file = path.join(OUT, `${state}-${vp}-${mode}-${name}.png`);
        await page.screenshot({
          path: file,
          fullPage: state === 'static',
          animations: 'disabled',
          caret: 'hide',
        });
        shots[name] = file;
        if (errors.length)
          console.log(
            `  ${name} ${state}-${vp}-${mode} errors:`,
            errors.slice(0, 3)
          );
        await ctx.close();
      }
      const r = await diffPng(
        shots.react,
        shots.remix,
        path.join(OUT, `${state}-${vp}-${mode}-DIFF.png`)
      );
      results.push({
        case: `${state}-${vp}-${mode}`,
        pct: +(r.ratio * 100).toFixed(3),
        changed: r.changed,
        sizeChanged: r.sizeChanged,
      });
    }
  }
}
await browser.close();
console.table(results);
