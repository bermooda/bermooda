// app/ui/public/entry.js
// The browser entry of every Remix page (`Document` loads it). `run()`
// hydrates the islands (`clientEntry` components) on the page and enhances
// links and forms into client navigations.

import { run } from 'remix/component';

const app = run({
  async loadModule(moduleUrl, exportName) {
    const mod = await import(moduleUrl);
    return mod[exportName];
  },
});
app.addEventListener('error', (event) => {
  console.error(event.error);
});

// Clickable table rows: server markup carries `role="link"` and `data-href`
// (the React admin's `onClick={() => navigate(…)}`), and one delegated
// listener follows them. Clicks on links and buttons inside the row win.
document.addEventListener('click', (event) => {
  const target = /** @type {Element} */ (event.target);
  const row = target.closest?.('[role="link"][data-href]');
  if (row && !target.closest('a, button, input, select, textarea, label')) {
    window.location.assign(/** @type {HTMLElement} */ (row).dataset.href);
  }
});
document.addEventListener('keydown', (event) => {
  const target = /** @type {Element} */ (event.target);
  const row = target.closest?.('[role="link"][data-href]');
  if (row === target && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    window.location.assign(/** @type {HTMLElement} */ (row).dataset.href);
  }
});

await app.ready();
// Lets tests and visual captures wait for hydration.
document.documentElement.dataset.hydrated = 'true';
