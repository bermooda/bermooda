// Browser entry: starts the Remix component runtime (hydration + navigation).
import { run } from 'remix/component';

const app = run({
  async loadModule(moduleUrl, exportName) {
    const mod = await import(moduleUrl);
    return mod[exportName];
  },
});
app.addEventListener('error', (event) => console.error(event.error));
await app.ready();
document.documentElement.dataset.hydrated = 'true';
