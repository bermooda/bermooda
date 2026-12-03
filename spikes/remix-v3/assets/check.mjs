// Spike B browser check: hydration, interaction, CSS, network shape.
import { createRequire } from 'node:module';

// Playwright is not a project dependency; resolve it from NODE_PATH.
const { chromium } = createRequire(import.meta.url)('playwright');

const url = process.argv[2] ?? 'http://localhost:4401/';
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
const requests = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
page.on('response', async (r) => {
  if (r.url().includes('/assets/'))
    requests.push([
      r.status(),
      r.headers()['cache-control'],
      r.url().replace(/^https?:\/\/[^/]+/, ''),
    ]);
});
const t0 = Date.now();
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForFunction(
  () => document.documentElement.dataset.hydrated === 'true',
  null,
  { timeout: 10000 }
);
const hydratedMs = Date.now() - t0;
const before = await page.textContent('[data-testid=total]');
await page.click('[data-testid=inc]');
await page.waitForFunction(
  (b) => document.querySelector('[data-testid=total]').textContent !== b,
  before
);
const after = await page.textContent('[data-testid=total]');
const stripe = await page.textContent('[data-testid=stripe]');
const radius = await page.$eval(
  '[data-testid=badge]',
  (el) => getComputedStyle(el).borderRadius
);
console.log(
  JSON.stringify(
    {
      hydratedMs,
      before,
      after,
      stripe,
      radius,
      errors,
      moduleRequests: requests.length,
      sample: requests.slice(0, 3),
    },
    null,
    2
  )
);
await browser.close();
