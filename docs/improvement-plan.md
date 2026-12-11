# Improvement plan

A standing list of improvement areas across bermooda (security, reliability,
performance, accessibility, testing, automation, scalability, maintainability,
documentation), worked through one area per pass. It complements, and does not
replace:

- [code-quality-review.md](code-quality-review.md): per-module code quality
  passes over `app/core`, `app/libs`, `app/routes` and `app/ui`;
- [audits/](audits/): deep audits of single modules.

## How to run a pass

1. Read this file and take the **first ⬜ area** in the table (lowest `#`).
   Skip an area only if it is blocked; write down why in its notes and in the
   log.
2. Check the evidence again on a fresh `origin/master`: it may be out of date.
   If the area is already solved, mark it ✅ with a note and take the next one.
3. Make the smallest change that solves the area completely, in one PR, with
   the usual gates (`npm run lint`, `npm run test`, `npm run build`, and the
   server gates in [AGENTS.md](../AGENTS.md) when the change reaches the
   server: `contract:verify`, a Playwright check of the affected pages).
   Shop-facing changes get a note in
   [upgrading/remix-v3.md](upgrading/remix-v3.md).
4. In the same PR, update this file: the area's status and notes (what changed,
   which gates ran), a line in the [progress log](#progress-log), and any new
   areas the pass found (append them to the table with the next free `#`;
   reorder only when a new area is clearly more urgent than the open ones).
5. If an area is too big for one PR, split it into numbered sub-areas
   (`4a`, `4b`, …) in the table and finish one per pass.

Status: ⬜ open · 🟨 in progress (named branch or PR) · ✅ done · ⛔ blocked
(reason in the notes).

## Areas

Ordered by priority: risk to shops first (security, data loss, broken
deploys), then guardrails that stop regressions, then everything else.

| #   | Area                                            | Category                  | Why (evidence, 2026-12-09)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ----------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cross-origin request protection (CSRF)          | Security                  | No CSRF defence beyond better-auth's own endpoints and `SameSite=Lax` cookies. Admin, cart, checkout and account forms are server form posts; Remix 3.3 ships `remix/middleware/cop`, which the router did not use.                                                                                                                                                                                                                                                                                          | ✅     | 2026-12-09. `crossOriginProtection()` in `app/router.js` (`cop`, `baseUrl` trusted, `POST /webhooks/{provider}` bypassed, rejections logged). Docs: `auth.md`, `plugins.md`, upgrade note. See the log.                                                                                                                                                                                                                                                                                                                |
| 2   | Vulnerable dependencies and an audit gate       | Security · Automation     | `npm audit --omit=dev`: 16 vulnerabilities (2 critical: `cross-spawn`; 10 high, e.g. `deepmerge-ts`, `effect`, better-auth adapters), all with non-breaking fixes. CI has no audit step, and there is no Dependabot or Renovate config.                                                                                                                                                                                                                                                                      | ✅     | 2026-12-09. `npm audit --omit=dev`: 0 (was 16). `npm audit fix`, plus `nodemailer` 10 and an `effect` override for `@prisma/config` (no non-breaking fix existed); better-auth 1.7 needed a data migration (credential `accountId` = user id). CI `Audit` job, `.github/dependabot.yml`. #291; see the log.                                                                                                                                                                                                            |
| 3   | Request body size limits                        | Security · Reliability    | Every form and upload handler calls `request.formData()` (or `json()`) with no size cap, including unauthenticated storefront posts (`/cart`, `/checkout`, `/account/*`) and `POST /api/admin/v1/media`. Node buffers the whole body.                                                                                                                                                                                                                                                                        | ✅     | 2026-12-10. `requestBodyLimit()` in `app/router.js` (`bodyLimit`, `#/libs/body-limit.server.js`): 1 MiB, 20 MiB on the upload routes; `Content-Length` checked up front, streamed bytes counted as handlers read; `413`. Upgrade note. See the log.                                                                                                                                                                                                                                                                    |
| 4a  | Security response headers                       | Security                  | No `Content-Security-Policy`, `X-Frame-Options`/`frame-ancestors` (admin can be framed: clickjacking), `X-Content-Type-Options`, `Referrer-Policy` or HSTS on any response (re-checked 2026-12-10 with `curl` on storefront, admin, `/_assets`, `public/` and both APIs). `remix/middleware/csp` (nonces) is available.                                                                                                                                                                                      | ✅     | 2026-12-10. `securityHeaders()` and `adminFrameProtection()` in `app/router.js`: `nosniff` and `Referrer-Policy` on every response, `X-Frame-Options: DENY` and `frame-ancestors 'none'` (`csp`) under `/admin`, HSTS when `baseUrl` is `https://` or the request came over TLS. Upgrade note. #313; see the log.                                                                                                                                                                                                      |
| 4b  | Content Security Policy                         | Security                  | 4a adds no CSP for scripts and styles: an injected `<script>` in a theme, plugin block or CMS page would run. Islands load as modules from `/_assets`, `render()` can stamp nonces (`remix/middleware/csp`), themes and plugins may inline scripts and styles, and checkout loads Stripe.js and PayPal. Storefront pages, account and checkout included, can still be framed. Found in area 4a.                                                                                                              | ✅     | 2026-12-11. `contentSecurityPolicy()` in `app/router.js` (`csp()`): a nonce-based `reportOnlyPolicy` on every page (`'strict-dynamic'`, Google Fonts, Stripe, `https:` images), reported to `POST /csp-reports` (both report formats, rate limited, past `cop`, URLs without query); enforced `frame-ancestors 'none'` and `X-Frame-Options` for account, cart, checkout and thank-you pages; HTML is `Cache-Control: private`; `getNonce(handle)` in the theme SDK. Upgrade note. Enforcing is 4c. #314; see the log. |
| 4c  | Enforce the Content Security Policy             | Security                  | 4b only reports: an injected `<script>` in a theme, plugin block or merchant HTML still runs. Open before enforcing: what real shops report (themes, plugins, analytics and chat snippets, merchant HTML), whether Reporting API reports arrive (headless Chromium sent none in the 4b checks, `report-uri` reports did), `form-action` (browsers apply it to the PayPal and Stripe Checkout redirects), fallbacks for browsers without `'strict-dynamic'`, and a setting for extra hosts. Found in area 4b. | ⬜     | Move `reportOnlyPolicy` to `policy` (keep a report-only policy for stricter tries). With the nonce in the enforced header, drop the `X-Remix-Frame` exception of `contentSecurityPolicy()`. Re-run the 4b Playwright check (admin, storefront, checkout, Stripe.js) with the policy enforced. Decide `frame-ancestors` for the rest of the storefront.                                                                                                                                                                 |
| 5   | Docker image build and boot in CI               | Automation · Reliability  | The image was broken on `master` twice over (`npm ci` without `--legacy-peer-deps`, `tsconfig.json` not copied) and nothing noticed, because CI never builds it. Fixed in the 2026-12-09 cleanup.                                                                                                                                                                                                                                                                                                            | ⬜     | CI job: `docker build`, run the image with placeholder env, migrate, expect `GET /admin` `200` and an island script `200`. Consider a `HEALTHCHECK` and a documented migrate step at start.                                                                                                                                                                                                                                                                                                                            |
| 6   | Boot without optional provider keys             | Reliability               | `app/core/payments/stripe.server.js` calls `new Stripe(process.env.STRIPE_SECRET_KEY)` at import, so a shop without Stripe keys crashes at startup (`Neither apiKey nor config.authenticator provided`). Seen running the production image.                                                                                                                                                                                                                                                                  | ⬜     | Create the client lazily, register the provider only when configured, and check the other providers (PayPal, Klarna, SES, Telegram) the same way. Test that the server boots with an empty env.                                                                                                                                                                                                                                                                                                                        |
| 7   | CI test matrix                                  | Testing · Automation      | CI runs `npm run test` on SQLite (`Test (SQLite)`) and Postgres (`Test (Postgres)`) since the Drizzle move (#302); the plan's 2026-12-09 evidence (Postgres only) was out of date. `npm run test:coverage` (82 % lines, 80.8 % branches, 80.4 % functions, margin ~37 branches) stays a local check: the maintainers decided to keep it out of CI (#289).                                                                                                                                                    | ✅     | 2026-12-10. Solved by #302 (both test jobs in `.github/workflows/ci.yml`); evidence corrected in the area 4a pass. Do not add the coverage gate to CI unless that decision changes.                                                                                                                                                                                                                                                                                                                                    |
| 8   | Automated accessibility checks                  | Accessibility · Testing   | Keyboard and focus checks were done by hand per migration PR; nothing checks accessibility automatically. `visual:admin` covers 272 admin states but not a11y.                                                                                                                                                                                                                                                                                                                                               | ⬜     | axe-core through Playwright over the `visual:admin` pages and the default theme's storefront pages; fix the serious findings, then gate on no new violations.                                                                                                                                                                                                                                                                                                                                                          |
| 9   | Type checking in CI                             | Maintainability           | `tsconfig.json` sets `checkJs`, and the code is JSDoc-typed ([jsdoc-type-review.md](jsdoc-type-review.md)), but `typescript` is not installed and nothing runs `tsc`.                                                                                                                                                                                                                                                                                                                                        | ⬜     | Measure the error count first; gate on `app/core` and `app/libs` with a baseline if the full tree is too noisy.                                                                                                                                                                                                                                                                                                                                                                                                        |
| 10  | Health endpoint and deploy checks               | Security · Operations     | `GET /health` compares `X-Health-Token` with `!==` (not constant time) and answers a missing token with `302 /404`. The image has no `HEALTHCHECK`, and nothing in the image applies migrations.                                                                                                                                                                                                                                                                                                             | ⬜     | `timingSafeEqual` (as `#/core/setup` does), a plain `404`, and documented deploy steps (migrate, health check).                                                                                                                                                                                                                                                                                                                                                                                                        |
| 11  | npm install-script allowlist                    | Automation                | npm 11 reports five packages whose install scripts are not covered by `allowScripts` (`better-sqlite3`, `prisma`, `@prisma/engines`, `esbuild`, `@parcel/watcher`; Prisma has since been removed). If npm starts enforcing it, installs silently lose the SQLite binding.                                                                                                                                                                                                                                    | ⬜     | Add the allowlist to `package.json` and check `npm ci` in a clean container.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 12  | Multi-instance readiness                        | Scalability               | Rate-limit buckets (`#/utils/rate-limit`, `TTLCache`), module-level caches (`TTLCache` and `Map`s in about 20 modules of `app/core`, `app/libs` and `app/utils`), and the SQLite queue (`@sturmfrei/litequu`) assume one process. Two instances double every rate limit and do not share cache invalidation.                                                                                                                                                                                                 | ⬜     | Document the single-instance assumption first; then a pluggable store (database or Redis) for rate limits and cache invalidation.                                                                                                                                                                                                                                                                                                                                                                                      |
| 13  | Storefront delivery performance                 | Performance               | Pages are compressed per request (Brotli q4) with no HTML caching or `ETag`; check `/_assets` cache headers, image variants (`srcset` from the WebP variants `#/core/storage` creates) and the size of the client entry.                                                                                                                                                                                                                                                                                     | ⬜     | Measure first (Lighthouse on the default theme's home, product, cart), then fix the largest items.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 14  | Database queries on hot paths                   | Performance · Scalability | About 1,600 Prisma calls in 78 modules (migration close-out). No review of N+1 queries or indexes for catalog listing, search, cart and order lists, under SQLite and Postgres.                                                                                                                                                                                                                                                                                                                              | ⬜     | Query-count tests for the storefront catalog and admin lists; add indexes with a migration.                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 15  | Observability                                   | Operations                | Logs are structured (pino) but carry no request id, and there are no metrics (latency, error rate, queue depth). Errors go to Telegram alerts.                                                                                                                                                                                                                                                                                                                                                               | ⬜     | Request id middleware (log context + response header); a minimal metrics endpoint or OpenTelemetry hook.                                                                                                                                                                                                                                                                                                                                                                                                               |
| 16  | Browser end-to-end smoke in CI                  | Testing                   | Route tests go through the router (`fetchApp`), but no browser flow runs in CI: sign-in with 2FA, add to cart, checkout (Stripe test mode is still blocked on a test key).                                                                                                                                                                                                                                                                                                                                   | ⬜     | Playwright against a seeded SQLite shop in CI; checkout with a fake payment provider.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 17  | Documentation index and archive                 | Documentation             | `docs/` has 24 files at its root, mixing living guides (`auth`, `themes`, `plugins`, `api`, `testing`) with finished plans (`phase-1-plan`, `before-hooks-plan`, …); `.cursor/plans/` describes the Vitest/React setup. No index says which is current.                                                                                                                                                                                                                                                      | ⬜     | `docs/README.md` index; move finished plans to `docs/archive/` with a status line; fix links.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 18  | OpenAPI drift check                             | Documentation · Testing   | `docs/openapi.yaml` documents the REST APIs, but no test compares it with the route map (`app/routes.js`), so new endpoints can go undocumented.                                                                                                                                                                                                                                                                                                                                                             | ⬜     | A test that lists `/api/v1` and `/api/admin/v1` routes from the route map and checks each against the spec.                                                                                                                                                                                                                                                                                                                                                                                                            |
| 19  | Sibling repositories after the migration        | Maintainability           | `bermooda/cli` and `bermooda/mcp` still test with Vitest; `theme-default`, `plugin-resend`, `cli` and `mcp` enable oxlint's `react` plugin; `cli/DESIGN.md` describes React Router dev. The CLI's React Router support for older shops is intended.                                                                                                                                                                                                                                                          | ⬜     | Decide per repo (Vitest is fine for a separate package); at least drop the `react` lint plugin where no JSX targets React and update `cli/DESIGN.md`.                                                                                                                                                                                                                                                                                                                                                                  |
| 20  | Auth hardening review                           | Security                  | Not reviewed since the move to server-side sign-in (Phase 5.1): session lifetime and rotation, 2FA enforcement for staff roles, password policy, lockout messages, invite and reset token lifetimes.                                                                                                                                                                                                                                                                                                         | ⬜     | Review against better-auth's options and OWASP ASVS level 1; record findings, fix in follow-up rows.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 21  | Per-module quality passes                       | Maintainability           | [code-quality-review.md](code-quality-review.md) still has open (⬜) areas.                                                                                                                                                                                                                                                                                                                                                                                                                                  | ⬜     | Work through them with that file's rules; mark this row ✅ when it has none left.                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 22  | Dev-dependency advisories                       | Security · Automation     | `npm audit` (dev included): 2 critical, `tinypool` <= 2.1.1 (prototype pollution to RCE in worker options) through `oxfmt` 0.62; the fix is `oxfmt` 0.82, which may reformat files. Not covered by the CI gate (`--omit=dev`). Found in area 2.                                                                                                                                                                                                                                                              | ✅     | 2026-12-09. `oxfmt` 0.82 (Dependabot offered 0.81, which still had the advisory). `npm audit` with dev dependencies: 0. The new version reformatted two admin islands and some Markdown; no rule changes. Replaces Dependabot #296.                                                                                                                                                                                                                                                                                    |
| 23  | Data migrations on PostgreSQL                   | Reliability · Data        | `prisma/migrations` was SQLite-only; PostgreSQL shops used `prisma db push`, so data migrations (such as `credential_account_id_is_user_id`, area 2) never ran there and had to be applied by hand. Found in area 2.                                                                                                                                                                                                                                                                                         | ✅     | 2026-12-09. Solved by the move from Prisma to Drizzle: `db/migrations/sqlite/` and `db/migrations/postgres/` each have a migration history, and `npm run db:migrate` applies it on both ([database.md](database.md)). Tests run on SQLite and Postgres in CI.                                                                                                                                                                                                                                                          |
| 24  | Feedback for oversized admin uploads            | Usability · Reliability   | Since area 3, an upload over 20 MiB gets `413` from the router. The product media grid then resets without a message (checked with Playwright). The SEO image island follows its upload the same way; the CSV import form was not checked. Found in area 3.                                                                                                                                                                                                                                                  | ⬜     | Check `file.size` in the islands against the limit (pass `MAX_UPLOAD_SIZE` as a prop) and show the error they show for a failed upload; check what the import form shows.                                                                                                                                                                                                                                                                                                                                              |
| 25  | Flaky gift-card contract                        | Testing                   | `contract:verify` fails on `GET /api/admin/v1/gift-cards` on a freshly seeded database, on `master` too: the seed inserts its gift cards in the same millisecond and the list orders by `createdAt` only, so the first card (and its JSON shape) varies. Found in area 3.                                                                                                                                                                                                                                    | ⬜     | Add a tie-breaker (`id`) to the list's order, or space the seed's `createdAt`; re-record if the shape changes.                                                                                                                                                                                                                                                                                                                                                                                                         |
| 26  | Catalog API answers unknown products with `200` | API · Correctness         | `GET /api/v1/catalog/:id` for an id that does not exist answers `200 {"product":null}`: the handler maps `PRODUCT_NOT_FOUND` to `404`, but `getProduct` returns `null` instead of throwing. Found in area 4a.                                                                                                                                                                                                                                                                                                | ⬜     | Answer `404 {"error":"Product not found"}` for `null`; check the other `/api/v1` detail routes and `docs/openapi.yaml`, and re-record the contract if it covers the case.                                                                                                                                                                                                                                                                                                                                              |

## Progress log

Newest first. One entry per pass: date, area, PR, what changed, gates.

### 2026-12-11: area 4b (Content Security Policy, report-only, #314)

Evidence re-checked on `origin/master` (a715d3b). Pages load one module
entry (`/_assets/app/ui/public/entry.js`) with an import map and module
preloads that `render()` stamps with the `csp()` nonce (only `/admin` had
one), `Document` inlines the color-mode script (no nonce), storefront pages add
JSON-LD blocks, every page loads Google Fonts, and islands hydrate from
`/_assets`. theme-default has no inline scripts or `<style>` elements, but 57
style attributes; product descriptions are merchant HTML (`unsafeHTML`). On
checkout, the `stripe_element` island loads Stripe.js through
`@stripe/stripe-js` (frames from `js.stripe.com`, calls to `api.stripe.com`);
PayPal and Stripe Checkout redirect. No plugin is installed by default, and no
installed code renders an `<iframe>`. Pages sent no `Cache-Control`.

- **`contentSecurityPolicy()`** in `app/router.js` replaces
  `adminFrameProtection()`: Remix's `csp()` for every request, with a
  nonce-based `reportOnlyPolicy` (`script-src 'nonce-…' 'strict-dynamic'`,
  `style-src 'self' 'nonce-…'` plus Google Fonts, `style-src-attr
  'unsafe-inline'`, `https:` images and media, Stripe's `connect-src` and
  `frame-src`, `object-src 'none'`, `base-uri 'self'`; no `form-action`,
  which browsers apply to the payment redirects), `report-uri` and
  `report-to` `/csp-reports`. `Document` stamps the nonce on its scripts and
  preloads, `renderErrorPage` passes it to `renderToString`, and themes and
  plugins read it with `getNonce(handle)` (`AppContext`, theme SDK).
- **`frame-ancestors 'none'`** (enforced) and `X-Frame-Options: DENY` now
  cover `UNFRAMEABLE_PATHS`: the admin, `/account`, `/cart`, `/checkout`,
  `/thank-you`. Catalog, content and plugin pages stay frameable (embedding a
  product is a fair use; nothing there acts on the shopper's account).
- The Remix runtime reads the nonce of a page it fetches for a client
  navigation from `Content-Security-Policy` when the response has one, and
  only otherwise from the report-only header. With the nonce-less
  `frame-ancestors` policy there, it did not move the new page's nonce to the
  document's, and its `<style nonce>` was reported (seen after admin
  sign-in). Responses to `X-Remix-Frame: true` requests, which a framing page
  cannot send, skip the enforced policy and keep `X-Frame-Options`.
- **`POST /csp-reports`** (`app/routes/csp-reports.js`): Reporting API and
  legacy reports, known fields only, strings cut at 300 characters, URLs
  without query and fragment (a reset-password URL carries its token), at most
  20 per request, logged as `Content Security Policy violation`; 30 requests a
  minute per client (`RATE_LIMITS['csp-reports']`), past `cop`
  (`CROSS_ORIGIN_BYPASS`).
- **Caching:** HTML responses get `Cache-Control: private`
  (`withPrivateCaching`, `public`/`s-maxage` dropped), so no shared cache
  hands one visitor's nonce to another. No handler set `Cache-Control` on HTML.
- Gates: `npm run lint`; `npm run test` 2138 of 2139 (new:
  `app/routes/content-security-policy.test.js` through `fetchApp`,
  `app/libs/content-security-policy.test.server.js`, a `Document` nonce test;
  the failure is the `plugin-resend` compatibility test, as in area 3);
  `npm run build`; `contract:verify` 123/124 (the flaky gift-card check, area
  25).
- Real server, Playwright (Chromium), a `securitypolicyviolation` listener on
  every page: storefront home, a product, add to cart, cart, search, checkout
  (filled), customer sign-in and six account pages, an order, the 404 page;
  admin sign-in, dashboard, products, a product, orders, an order, customers,
  settings, themes, plugins, menus, the admin 404: 29 pages, 866 scripts, no
  violation. Stripe.js and a Payment Element mounted under the `/cart`
  headers by a nonce'd module, as the island does (deferred-intent mode,
  Stripe's public test key, since checkout needs live keys): Stripe.js loaded,
  element ready, no violation. A page on another origin can frame `/` and a
  product, not `/cart`, `/checkout`, `/account/login`, `/thank-you/…` or
  `/admin`. An injected inline script was reported to `/csp-reports` through
  `report-uri` and logged without the URL's token; Chromium (headless, also
  over HTTPS) sent no Reporting API reports, so that path is covered by the
  route tests only.
- Found: area 4c (enforce the policy).

### 2026-12-10: area 4a (security response headers, #313)

Evidence re-checked on `origin/master` (fcd392e) with `curl` against
`server.js`: storefront pages (`/`, `/cart`), the admin sign-in page and its
redirects, `/_assets` scripts and stylesheets, the 404 pages and both APIs
sent no `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`,
`Referrer-Policy` or `Strict-Transport-Security`, and nothing in `app/` set
them. Nothing in the app or theme-default uses an `<iframe>`, so the admin
needs no framing. The area is split: 4a, the static headers; 4b, a CSP for
scripts and styles.

- **`securityHeaders()`** in `app/router.js`, right after the access log, so
  redirects, error pages, `/_assets`, `public/` and the cross-origin and body
  limit rejections get it too: `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: strict-origin-when-cross-origin` on every response,
  `X-Frame-Options: DENY` under `/admin` (`/admin` and `/admin/*`, not
  `/administrator`). The generic middleware is `responseHeaders`
  (`#/libs/security-headers.server.js`); a value a handler set is kept, and
  responses with immutable headers (`Response.redirect()`) are copied.
- **`adminFrameProtection()`** runs `remix/middleware/csp` for `/admin` with
  `frame-ancestors 'none'` only. `csp()` adds the header to HTML responses
  only and keeps a page's own policy as a second one; it also sets a request
  nonce, which `render()` stamps on import maps and preloads, unused while no
  policy names it.
- **HSTS** (`max-age=31536000`, no `includeSubDomains`) when `baseUrl` is
  `https://` or the request URL is: TLS usually ends at a proxy, and the app
  ignores `X-Forwarded-Proto` (README, "Behind a reverse proxy"). Browsers
  ignore HSTS on plain-HTTP responses, so a direct `http://` hit is harmless.
- Gates: `npm run lint`; `npm run test` 2114 of 2115 (new:
  `app/routes/security-headers.test.js` through `fetchApp`, 4 of its 5 router
  tests fail without the middleware, and
  `app/libs/security-headers.test.server.js`; the failure is the
  `plugin-resend` compatibility test, as in area 3); `npm run build`;
  `contract:verify` 124/124 on a freshly seeded database (the gift-card
  check of area 25 is flaky and passed this time).
- Real server: `curl` shows the headers on `/`, `/cart`, `/admin`,
  `/admin/dashboard` (`302`), `/admin/nowhere`, `/_assets/…/entry.js`,
  `/_assets/styles/app.css`, `/api/admin/v1/products` (`401`) and the 404s.
  Playwright, Chromium: storefront home, a product, add to cart, cart and
  checkout; admin sign-in, dashboard, products and a product page: 268
  scripts and 16 stylesheets loaded, no failed request, no console error. A
  page on another origin that frames `/admin/dashboard` gets Chromium's
  error page in the frame.
- Area 7's evidence was out of date: CI has run the tests on SQLite since
  #302. Marked ✅.
- Found: areas 4b (Content Security Policy) and 26 (catalog API answers
  unknown products with `200`).

### 2026-12-10: area 3 (request body size limits)

Evidence re-checked on `origin/master` (7dde78f): about 70 handlers call
`request.formData()`, `json()` or `text()` with no cap, among them the
unauthenticated `/cart`, `/checkout`, `/account/*`, `/products/:slug`,
`/api/set-locale`, the storefront API and better-auth's sign-in endpoints.
Uploads go to `POST /admin/products/:id` (product images), `/admin/settings`
(SEO image), `/admin/import` (CSV), `POST /api/admin/v1/media`, and
`POST /api/admin/v1/imports` takes a CSV inside JSON. Nothing checked any
file size.

- **`requestBodyLimit()`** in `app/router.js`, after the cross-origin check:
  1 MiB for every body, 20 MiB for the upload routes above and plugin admin
  actions (`POST /admin/plugins/:pluginId/*`, which read their own bodies).
  The generic middleware is `bodyLimit` (`#/libs/body-limit.server.js`). A
  declared `Content-Length` over the limit gets `413 Content Too Large`
  (`Connection: close`) before any handler runs. Otherwise the body is
  counted as a handler reads it: past the limit the read fails with
  `BodyTooLargeError`, and whatever the handler returns or throws (the admin
  API's JSON parser turns it into a `400`) becomes the `413`. Bodies nobody
  reads are not read, so an unauthenticated post to an admin upload route
  is turned away by the auth middleware without buffering it. Rejections are
  logged as `Request body too large`.
- **The request is a copy.** Counting needs a new `Request` with the
  counting stream. server.js records the client address in a `WeakMap`
  keyed by the original request (`getSocketAddress`, used for rate limits
  with `TRUST_PROXY=0`); `bodyLimit` carries it over. One test compared the
  request by identity and now compares its URL.
- **Not used: `remix/form-data-parser`.** Its `maxFileSize`, `maxFiles`,
  `maxParts` and `maxTotalSize` (defaults 2 MiB, 20, 1000, and
  `maxFiles * maxFileSize + 1 MiB`) only protect handlers that call
  `parseFormData()`. The router cap covers every reader, JSON, webhooks,
  better-auth and plugin code included. Every upload form sends one file, so
  a per-file limit would equal the total.
- Gates: `npm run lint`; `npm run test` 2103 of 2104 (new:
  `app/routes/body-limits.test.js` through `fetchApp`, 5 of its 6 fail
  without the middleware, and `app/libs/body-limit.test.server.js`; the
  failure is the `plugin-resend` compatibility test, which needs the dev
  dependency the session cannot download); `npm run build`;
  `contract:verify` 123/124 on a freshly seeded database, the same on
  `master` (area 25).
- Real server (`server.js`): `curl` posts of 2 MB to `/cart`, with
  `Content-Length` and chunked, get `413` with `connection: close`; a normal
  cart post works. Playwright, Chromium: add to cart (`302`) and the cart
  page; admin sign-in, then on a product's media grid a 5 MiB image passes
  the limit (the handler answers, here `Upload failed.` with no storage
  configured) and a 21 MiB image gets `413`, with no message (area 24).
- Found: areas 24 (feedback for oversized admin uploads) and 25 (flaky
  gift-card contract).

### 2026-12-09: area 22 (dev-dependency advisories)

`oxfmt` 0.62 → 0.82 removes the critical `tinypool` advisory; `npm audit`
(dev included) reports 0. Dependabot's #296 offered 0.81, which still had
it and failed lint on formatting, so this pass replaces it. The new version
reformatted 15 files (two admin islands, the rest Markdown). Gates: `npm run
lint`, `npm audit`, CI.

### 2026-12-09: area 23 (data migrations on PostgreSQL)

Solved by replacing Prisma with Drizzle ORM 1.0 (RC). The schema lives in
`app/libs/db/schema/`; `npm run db:generate` writes a migration for SQLite and
one for Postgres, and `npm run db:migrate` applies them (and takes over a
database Prisma created). Tests run against a real database per test file on
both dialects. Gates: `npm run lint`, `npm run test` on SQLite and Postgres
(2089 of 2090; `plugin-resend` could not be installed in the session's
sandbox).

### 2026-12-09: area 2 (vulnerable dependencies and an audit gate, #291)

Evidence re-checked on `origin/master` (2be32e9): `npm audit --omit=dev`
reported the same 16 (2 critical, 10 high, 1 moderate, 3 low). The plan's
"all with non-breaking fixes" was not quite right: `npm audit fix` (without
`--force`) left 4 high.

- **`npm audit fix`** (lockfile only): `better-auth` 1.6.26 → 1.7.30,
  `prisma`/`@prisma/*` 7.9.1 → 7.10.1, `sharp` 0.35.3 → 0.35.6, `nodemailer`
  9.0.5 → 9.1.1, `cross-spawn`, `zod`, `fast-uri`, `mysql2`, `source-map-js`,
  `deepmerge-ts` (8, inside `@prisma/config`), and `esbuild` 0.27.7 → 0.27.2
  (`@remix-run/test` allows `^0.27.1`; 0.27.3 to 0.28.0 are affected). All
  within the declared ranges.
- **Left by `audit fix`:** `nodemailer` (every fix is in 10.x) and `effect`
  3.20.0, pinned by `@prisma/config` in every 7.x release (the only offered
  fix was a downgrade to prisma 6.12). `nodemailer` is now `^10.6.5`: its only
  breaking change is Node ≥ 20, and the default ESM export the adapter uses is
  unchanged. `package.json` `overrides` lifts `effect` to `^3.22.6` for
  `@prisma/config` (same major; `prisma generate`, `migrate deploy` and
  `db push` work).
- **better-auth 1.7 was not a drop-in.** Its email sign-in only accepts a
  credential account whose `accountId` is the user's id (1.6 accepted any). The
  first-admin onboarding (`#/core/admin-onboarding`) and the seed stored the
  email there, so the seeded admin got `401 Invalid email or password`. No
  patched 1.6 exists (the critical advisory, OAuth state usable as a magic link,
  is fixed in 1.7.7). Onboarding and the seeds now use the user's id, and the
  migration `credential_account_id_is_user_id` repairs `Account` and
  `CustomerAccount` rows (checked on an old-style SQLite database: 1 admin and
  15 customers repaired; and with `prisma db execute` on PostgreSQL 16, where
  OAuth rows stayed untouched). The upgrade note covers both; PostgreSQL shops
  run the SQL by hand (area 23).
- **Gate:** a CI `Audit` job runs `npm audit --omit=dev --audit-level=high`
  (reads the lockfile, no install). `npm audit --omit=dev`: 0.
- **Updates:** `.github/dependabot.yml`, weekly npm and GitHub Actions updates;
  npm groups `remix` (`remix`, `@remix-run/*`), `prisma` (`prisma`,
  `@prisma/*`) and `better-auth` (`better-auth`, `@better-auth/*`).
- Gates: `npm run lint`, `check:i18n`, `npm run build`; `npm run test`
  2033/2034 locally: the session could not download the dev dependency
  `@bermooda/plugin-resend` (a GitHub tarball; 403 from the egress proxy), so
  its compatibility test failed with `Cannot find module`; CI runs it.
  `contract:verify` 124/124 on a fresh database with theme-default from a
  sibling checkout (installed `engine` patched to `>=0.13.0`, then restored).
  Playwright, Chromium: admin sign-in to `/admin/dashboard` and
  `/admin/orders`, customer sign-in and `/account/orders`, add to cart,
  customer registration.
- Found: areas 22 (dev-dependency advisories) and 23 (data migrations on
  PostgreSQL).

### 2026-12-09: Remix v3 clean-up and area 1 (cross-origin protection)

**Clean-up after the Remix v3 migration** (not an area; found while starting
this plan):

- **Docker image fixed.** `docker build` failed at `npm ci`: since React left
  the lockfile (Phase 6), `npm ci` without `--legacy-peer-deps` wants
  `react` for `@prisma/studio-core`'s required peer. CI passed the flag, the
  Dockerfile did not. A root `.npmrc` now sets `legacy-peer-deps=true` (as
  theme-default does), the Dockerfile copies it, and CI, the publish workflow
  and the Cursor install script drop the flag. The image then crashed at
  startup (`Cannot find package 'react'`): `tsconfig.json`, which names the
  JSX runtime for `remix/node-tsx`, was not in the image. The Dockerfile copies
  it, and `package.json` `files` lists it, so the npm package has it too (no
  Remix release was published yet; 0.13.0 predates the migration). Checked by
  building the image and running it: `GET /admin` `200`, stylesheet and island
  script `200`.
- **Stale references:** README (Vitest), `.vscode/tasks.json`
  (`react-router dev`), comments in `#/core/plugins/html.server.js`,
  `#/core/i18n/translate.js` and the plugin-resend compatibility test, the
  migration plan's C4 progress line (merged in #288), `package.json` `files`
  (`app/test-setup.js` no longer exists), and the unused CI stub
  `.github/_workflows/ci.yml` (GitHub never ran it).
- Found while doing this: areas 5, 6, 10 and 11.

**Area 1, cross-origin request protection.** `crossOriginProtection()` in
`app/router.js` runs Remix's `cop` middleware for every request, after the
error middleware: unsafe browser requests (POST, PUT, PATCH, DELETE) whose
`Sec-Fetch-Site` is `cross-site` or `same-site`, or (without it) whose `Origin`
host differs from the request's, get `403` before any route runs, and a warning
is logged. Requests without either header (API clients, webhooks, `curl`) pass;
`baseUrl` (better-auth's trusted origins) is trusted; `POST /webhooks/{provider}`
is bypassed. Payment returns (Stripe, PayPal) are GET redirects, so checkout is
not affected.

- Gates: `npm run lint`; `npm run test` 2037/2037 (+6 in
  `app/router.test.server.js`; 2 of them fail without the middleware);
  `npm run build`; `contract:verify` 124/124 on a freshly seeded database
  (theme-default's installed `engine` patched to `>=0.13.0`, as the migration
  plan's gate notes describe).
- Playwright, Chromium, dev server: admin sign-in (`302`), a signed-in save on
  `/admin/loyalty` (`200`) and add-to-cart (`302`) work; a page on another
  origin that submits forms to `/admin/settings` and `/cart` with the admin's
  cookies gets `403 Forbidden: cross-origin request`.
