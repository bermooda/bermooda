# Remix v3 migration — Phase 0 findings

> **Date:** 2026-12-03. **Plan:** [2026-12-03-remix-v3-migration.md](../plans/2026-12-03-remix-v3-migration.md).
> **Versions tested:** `remix@3.3.0`, `@remix-run/ui@0.14.0`, `@tailwindcss/cli@4.3.3`, Node 24.23, pinned exactly in `package.json` (dev dependencies until Phase 1).
> **Code:** [`spikes/remix-v3/`](https://github.com/bermooda/bermooda/blob/bddf40db844b6f76469f08edfe75bd77ed509658/spikes/remix-v3/README.md) (throwaway, deleted in Phase 1; the link points at the last commit that has it), plus two permanent guardrails: `scripts/admin-visual-baseline.mjs` and `scripts/http-contract.mjs`.

**Verdict: go.** The three spikes found no blocker. The admin can be rebuilt on `remix/component` with pixel-identical output, `app/core` runs unchanged under Remix, and themes can keep their contract with three small additions. Everything below that changes the plan is marked **→ plan**.

---

## Spike A — runtime

A Remix router (`remix/router` + `remix/node-fetch-server`) runs as the real server, loads `app/` from source through `remix/node-tsx`, and falls through to the React Router build with `createRequestHandler(build)` as `defaultHandler`.

| Question                                                                                        | Result                                                                                                                                       |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma 7 client (generated `.ts`), better-auth, LiteQuu, bootstrap, theme discovery from source | All work. Boot to listening: **~190 ms**.                                                                                                    |
| React Router fallback behind Remix                                                              | Storefront, admin, API, sitemap, robots, static files all served. HTTP contract suite: **123/123 unchanged** through the Remix front server. |
| React JSX loaded from source (`app/emails/*.jsx`)                                               | Works. node-tsx defaults to React's automatic runtime when no `tsconfig.json` applies.                                                       |
| Prod from source or from a build?                                                               | **From source**, like the Remix starter (`node --import remix/node-tsx server.js`). Boot cost is negligible.                                 |

**A1. Two module graphs is a real hazard.** With a stock React Router build, the fallback carries its own bundled copy of `app/core`: bootstrap ran **twice**, which meant two plugin registries, two event buses, two TTL caches and **two abandoned-cart schedulers**. Fix (tested): build the React Router server bundle with `#/core|libs|utils|emails` and `#bermooda.config` marked external, so both sides import the same source modules. Bootstrap then runs once, and the server bundle shrinks from 2.78 MB to 1.07 MB (`runtime/vite.shared-graph.config.js`). **→ plan, Phase 1.**

**A2. Node needs help with four Vite-only features** in today's `app/`. node-tsx transforms syntax but does not change Node's module resolution:

| Feature                                     | Uses in `app/` | Phase 1 (shim in a loader hook)                             | Final state                                                                                             |
| ------------------------------------------- | -------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `#/…` alias, `#bermooda.config`             | everywhere     | resolve hook                                                | `package.json` `"imports": { "#/*": "./app/*" }`                                                        |
| Extensionless and directory-index imports   | **2,325**      | resolve hook probes `.js/.jsx/index.js`                     | codemod to explicit extensions (Phase 6). This reverses today's "no file extensions" rule in CLAUDE.md. |
| JSON import without `with { type: 'json' }` | 1 file + globs | resolve hook adds the attribute                             | add the attribute to `app/core/extensions/engine.server.js` (Vite accepts it too)                       |
| `import.meta.glob` / `import.meta.env`      | 8 / 2          | load hook rewrites to an `fs.globSync` + `import()` runtime | Phase 3 runtime discovery (already planned)                                                             |

The hooks are about 120 lines (`runtime/hooks.mjs`, `runtime/register.mjs`). The browser side does not need them: `remix/assets` (oxc-resolver with extension probing and `tsconfig: 'auto'`) resolved extensionless `#/core/currency/format` on its own. **→ plan, Phases 1 and 6.**

**A3. Theme and plugin packages must be ESM.** node-tsx picks ESM vs CommonJS from the nearest `package.json` `"type"`. `@bermooda/theme-default` has none, so its `.jsx` files loaded as CommonJS and failed. Adding `"type": "module"` is harmless under Vite today. **→ plan, theme/plugin contract.**

## Spike B — assets

| Question                                                                                                                                                               | Result                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tailwind without Vite                                                                                                                                                  | `@tailwindcss/cli` builds `app/styles/app.css` in ~0.5 s with the existing extension-source sync. Output: **74,023 B vs 74,026 B** from Vite. The only rule difference is `rounded-full` (`3.40282e38px` vs `2147483647px`), which renders the same (0 px diff in Spike C, which has `rounded-full` badges). |
| Island inside `app/themes/<slug>/` importing a theme-only npm package (`@stripe/stripe-js` in the theme's own `node_modules`), a `#/` core helper and a sibling module | Works. `remix/assets` resolves the nested package and emits import-map **scopes** per theme folder. Hydrated, interactive, no console errors.                                                                                                                                                                |
| Production mode                                                                                                                                                        | `fingerprint: true, minify: true`: URLs like `entry.@sMDMdN.js` with `Cache-Control: public, max-age=31536000, immutable`.                                                                                                                                                                                   |

**B1. JSX runtime comes from `tsconfig.json`, not pragmas.** The browser compiler ignored `/** @jsxImportSource remix/component */` and emitted classic `React.createElement` (`React is not defined`). A `tsconfig.json` with `"jsxImportSource": "remix/component"` next to the file fixed it. During the transition, React and Remix JSX coexist by directory: Remix code lives under a folder with its own `tsconfig.json`, and React code has none. Themes and plugins ship one. **→ plan, theme/plugin contract and Phase 3.**

**B2. Browser-reachable extension packages need an allowlist entry.** `allowPackages` only covers root `node_modules`. A theme's nested dependency needed `allowFiles: ['app/themes/*/node_modules/@stripe/stripe-js/**']`. Allowing a whole `node_modules` folder would expose every file in it, so generate the list from a manifest field instead, e.g. `bermooda.browserPackages: ["@stripe/stripe-js"]`. **→ plan, theme/plugin contract.**

**B3. Unbundled by design.** The demo page loads 29 ES modules (41 for the admin page), each with `<link rel="modulepreload">`. Fine over HTTP/2. Keep HTTP/2 at the proxy in production.

**B4. `/assets` URL space.** The asset server's mounts (`/assets/app/…`, `/assets/npm/…`) and the existing `public/assets/images/…` can share `/assets` as long as `staticFiles(public)` runs before the asset route and no public folder is named `app` or `npm`.

## Spike C — admin fidelity

Rebuilt the admin shell (desktop sidebar, collapsible nav groups, user menu with color-mode switch, mobile drawer, 2FA banner) and the dashboard page (stat tiles, sticky table, status badges, clickable rows) with `remix/component` + `@remix-run/ui`. It uses the same `app/core` loaders, the same i18n catalogs and the **same class strings**, and compares against the running React admin (`admin-shell/compare.mjs`).

| State                               | Light          | Dark            |
| ----------------------------------- | -------------- | --------------- |
| Dashboard, desktop 1440 (full page) | **0 px**       | **0 px**        |
| Dashboard, mobile 390 (full page)   | **0 px**       | **0 px**        |
| User menu open + keyboard highlight | **0 px**       | **0 px**        |
| Nav group expanded                  | **0 px**       | **0 px**        |
| Mobile drawer open                  | 1.4 % (see C4) | 0.03 % (see C4) |

Behavior checked in the browser: hydration without warnings, arrow-key navigation, Escape closes and returns focus to the trigger, the color toggle updates `<html class>` and the `theme` cookie, and table rows navigate.

JS on the wire for the dashboard (production modes): **React 190 KB → Remix 76 KB (−60 %)**. Warm load to network idle locally was 836 ms vs 711–756 ms, over HTTP/1.1 without preload tuning.

**C1. Class strings copy verbatim.** `className` works in `remix/component`. Only the Headless UI state variants change, because `@remix-run/ui` owns those attributes:

| Headless UI                                             | `@remix-run/ui`                                                                     | Admin uses |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------- | ---------- |
| `data-focus:` (menu item highlight)                     | `data-highlighted:`                                                                 | 18         |
| `data-active:` / `data-open:` (trigger)                 | `aria-expanded:`                                                                    | few        |
| `anchor="top end"` + `--anchor-gap` + `--anchor-offset` | `menu.trigger({ placement: 'top-end', offset, offsetX })`                           | per menu   |
| `Transition` `data-closed:`/`data-leave:`               | keep the classes, toggle `data-closed` in the island (or `@remix-run/ui/animation`) | 6 / 3      |

This is a mechanical class codemod, with no visual change. **→ plan §2.4 replaces "wrappers emit Headless UI attributes".**

**C2. `@remix-run/ui@0.14` has no dialog** (it has accordion, anchor, animation, combobox, form, listbox, menu, popover, select, tabs, toast, toggle). Its README calls the package "currently unstable". The drawer uses a native `<dialog>` (`showModal()` gives focus trapping, Escape and the top layer). Pin the version exactly and wrap every primitive in `app/components/ui/` so API churn stays in one place. **→ plan §2.4.**

**C3. Icons: generate, don't depend.** `admin-shell/generate-icons.mjs` renders the needed Heroicons once at generation time and writes a dependency-free Remix `Icon` component. The output is byte-identical SVG (0 px diff) with no React at runtime. **Confirms plan §2.4.**

**C4. The visual gate will flag correct fixes too.** The only drawer diff is behind the backdrop: in React, the sticky table header (`z-10`) paints _above_ the overlay, which is a stacking bug. The native `<dialog>` top layer fixes it. The gate needs a reviewer sign-off path, which the plan already has. Expect a handful of these.

**C5. Server must know client-only state.** React hid color mode behind a `mounted` flag, which made the first paint wrong in dark mode. Remix reported a hydration mismatch until the island got the server-side value from the `theme` cookie. Rule for every island: derive initial state from request data, never from `window` during render.

**C6. Not covered:** an editor form (inputs, validation errors, pending state, locale tabs). That moves to the Phase 3 UI-kit fixtures.

## Guardrail 1 — admin visual baseline

`npm run visual:admin -- capture --out <dir>` and `npm run visual:admin -- compare <baseline> <candidate>` (see the script header).

- Routes come from `app/routes.js`. Detail pages are resolved by crawling links and, where lists use `tr[role="link"]` click handlers, by clicking the first row. Coverage: **67 pages × light/dark × desktop/mobile = 268 screenshots in 3.5 min**.
- **Zero noise** between two runs. A 1 × 40 px tamper is detected. Diffs use `sharp`, which is already a dependency.
- **Seeded dates are relative to the seed run** ("Created December 3, 2026"). Capture baseline and candidate in the **same job against the same database** (old build, then new build), not from screenshots stored weeks earlier. **→ plan, Phase 5 gate.**
- Not covered yet: plugin admin pages (no plugin installed in the fixture), logged-out auth pages, PDF document routes.

## Guardrail 2 — HTTP contract snapshot

`npm run contract:record` / `npm run contract:verify [-- --base URL --origin URL]`. Snapshot: `test/contract/http-contract.snapshot.json`.

- **123 contracts**: every GET under `/api/v1`, `/api/admin/v1`, `/sitemap.xml` and `/robots.txt` (params filled from list responses), plus 24 curated mutation and negative cases (cart flow, auth failures, setup, webhooks, locale/currency redirects, better-auth sessions, health). Each contract records status, media type, redirect target, `Allow`, cookie names and JSON shape.
- Stable across runs, and identical through the Spike A Remix front server.
- A random admin API key is created in the local SQLite database for each run and deleted afterwards. The script refuses non-`file:` databases.

**Existing bugs the snapshot exposed.** Today's behavior is recorded as the contract. Fix these in their own PRs and re-record:

| Request                                                      | Today                                                       | Expected                                                  |
| ------------------------------------------------------------ | ----------------------------------------------------------- | --------------------------------------------------------- |
| `POST /api/admin/v1/products` with `{}`                      | **201, creates an empty product** (excluded from the suite) | 400/422                                                   |
| `DELETE /api/v1/cart/:token/lines/<unknown>`                 | 500 `text/plain`                                            | 404 JSON                                                  |
| `GET /api/v1/catalog?page=abc&limit=-1`                      | 500 `text/plain`                                            | 400 JSON                                                  |
| `GET /webhooks/stripe`                                       | 400                                                         | 405 with `Allow: POST` (fetch-router gives this for free) |
| `POST /api/admin/v1/setup/admin` without token, admin exists | 409                                                         | 401 `SETUP_TOKEN_REQUIRED` per docs/api.md                |

## Other findings

- **release-please would have shipped 1.0.0.** Neither `bermooda` (default) nor `theme-default`/`plugin-resend` (explicit `false`) nor `mcp` set `bump-minor-pre-major`, so one `feat!` or `BREAKING CHANGE:` commit on a 0.x version releases 1.0.0. Now set to `true` in all four, and the pre-1.0 no-marker rule is in each repository's `AGENTS.md` and `.cursor/rules`. `@bermooda/cli` is already 1.4.2: its migration changes stay backward compatible. **→ plan §1.1.**
- **Staying on 0.x breaks the engine-based React-theme skip.** Existing themes declare `bermooda.engine: ">=0.1.0"`, which every 0.x release satisfies. The plan now uses an explicit `bermooda.contract` field (missing = 1 = React, Remix = 2). **→ plan §3/§4.**
- `remix` requires **Node ≥ 24.3** (`engines`). bermooda says `>=24`. **→ plan, Phase 1.**
- Remix's own conventions are `app/routes.ts` (URL map, matches our `app/routes.js`), `app/router.ts`, `app/actions/<name>/controller.tsx` and browser code in `public/` folders. `remix routes` and `remix doctor` check the `app/actions` layout. Decide in Phase 2 whether to adopt `app/actions/` (and get the tooling) or keep `app/routes/**` as handler modules. **→ plan, Phase 2 decision.**
- The built-in `render()` middleware (`remix/middleware/render`) provides `context.render(<Page />)` with client-entry resolution through the asset server. The plan's own `render.server.jsx` shrinks to a `Document` + layout wrapper. **→ plan §2.2.**
- `remix` ships its docs in `node_modules/remix/INDEX.md` and `guides/`, matching the installed version. Point agent instructions at them in Phase 1.
- better-auth checks `Origin` against `baseUrl`. Contract and e2e runs against another port need the configured origin.
- **Dependency footprint.** Adding `remix`, `@remix-run/ui` and `@tailwindcss/cli` added 200 lockfile entries: 122 are platform-specific optional binaries (oxc, lightningcss, parcel-watcher; only the current platform's get installed), about 50 are `@remix-run/*` packages behind the one `remix` dependency, and the rest are small utilities. `remix` depends on `@remix-run/test`, which pulls **esbuild**, so esbuild stays in the tree after Vite is removed. The only version change to an existing package was `es-module-lexer` 2.1.0 → 2.3.2.
