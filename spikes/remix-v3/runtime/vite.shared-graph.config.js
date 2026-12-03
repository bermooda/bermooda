// Spike A — React Router build whose server bundle does NOT inline app/core,
// app/libs, app/utils or app/emails. Those stay as `#/…` imports resolved at
// runtime by Node, so the fallback and native Remix routes share one module
// graph (one plugin registry, event bus, scheduler, TTL caches).
import { mergeConfig } from 'vite';

import base from './vite.config.js';

const SHARED = /^#\/(core|libs|utils|emails)\//;

export default mergeConfig(base, {
  environments: {
    ssr: {
      build: {
        rollupOptions: {
          external: (id) => SHARED.test(id) || id === '#bermooda.config',
        },
      },
    },
  },
});
