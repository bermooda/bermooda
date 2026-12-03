# Remix v3 migration — Phase 0 spikes

Throwaway code that answered the Phase 0 questions of
[the migration plan](../../docs/superpowers/plans/2026-12-03-remix-v3-migration.md).
Results are in
[the findings](../../docs/superpowers/specs/2026-12-03-remix-v3-phase-0-findings.md).
Nothing here ships; delete the folder once Phase 1 lands.

All spikes need Node ≥ 24.3, a seeded database (`npm run seed`), and the
installed default theme marked as ESM: add `"type": "module"` to
`app/themes/default/package.json` (see finding A3).

| Spike           | Run                                                                                                                                                                                                                                                                                                             | What it shows                                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A — runtime     | `spikes/remix-v3/runtime/build-shared-graph.sh` then `node --env-file=.env --import ./spikes/remix-v3/runtime/register.mjs spikes/remix-v3/runtime/server.mjs` (port 4400)                                                                                                                                      | Remix router in front, React Router build as fallback, `app/` loaded from source, one shared module graph            |
| B — assets      | `npx tailwindcss -i app/styles/app.css -o build/spike/app.css --minify` then `node --import ./spikes/remix-v3/runtime/register.mjs spikes/remix-v3/assets/server.jsx` (port 4401; `SPIKE_PROD=1` for fingerprinted assets), check with `node spikes/remix-v3/assets/check.mjs`                                  | `remix/assets` serving a theme island that imports a theme-only npm package, a `#/` core helper and a sibling module |
| C — admin shell | `npx tailwindcss -i spikes/remix-v3/admin-shell/admin.css -o build/spike/admin.css --minify` then `node --env-file=.env --import ./spikes/remix-v3/runtime/register.mjs spikes/remix-v3/admin-shell/server.jsx` (port 4402), compare with `node spikes/remix-v3/admin-shell/compare.mjs` (React admin on :3000) | Admin shell + dashboard on `remix/component` + `@remix-run/ui`, pixel-compared with the React admin                  |

`runtime/register.mjs` + `runtime/hooks.mjs` are the Node loader shims that
let today's Vite-flavored `app/` source run on Node (aliases, extensionless
imports, JSON imports, `import.meta.glob`). `admin-shell/generate-icons.mjs`
regenerates `admin-shell/public/icons.jsx` from `@heroicons/react`.
