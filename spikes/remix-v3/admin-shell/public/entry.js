import { run } from 'remix/component';

const app = run({
  async loadModule(moduleUrl, exportName) {
    const mod = await import(moduleUrl);
    return mod[exportName];
  },
});
app.addEventListener('error', (event) => console.error(event.error));

// Generic replacement for the React `onClick={() => navigate(...)}` table rows:
// server markup carries data-href, one delegated listener handles them all.
document.addEventListener('click', (event) => {
  const row = event.target.closest('[role="link"][data-href]');
  if (row && !event.target.closest('a, button'))
    window.location.assign(row.dataset.href);
});
document.addEventListener('keydown', (event) => {
  const row = event.target.closest?.('[role="link"][data-href]');
  if (row && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    window.location.assign(row.dataset.href);
  }
});

await app.ready();
document.documentElement.dataset.hydrated = 'true';
