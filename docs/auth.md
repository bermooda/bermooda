# Authentication Architecture

bermooda uses a **dual-auth** design: two separate better-auth instances, each
with its own cookie namespace, base path, and set of tables. The two
instances share no session state and no cookies. Both sign with
`BETTER_AUTH_SECRET` ([configuration.md](configuration.md#sign-in-and-setup)).

---

## Instances

### Admin auth

| Property      | Value                                        |
| ------------- | -------------------------------------------- |
| File          | `app/libs/auth/admin/index.server.js`        |
| Base path     | `/admin/auth`                                |
| Cookie prefix | `bermooda_admin_`                            |
| Tables        | `User`, `Session`, `Account`, `Verification` |
| Plugins       | `twoFactor`                                  |
| Callback URL  | `/admin/dashboard`                           |

Handles staff/admin logins. Maps to the standard better-auth model set
(`User`, `Session`, `Account`, `Verification`), defined in
`app/libs/db/schema/tables.server.js`.

Admin `twoFactor` uses email OTP (`skipVerificationOnEnable: true`). New users
default to `twoFactorEnabled: false`. Bootstrap/seed keeps 2FA off until email
is ready; new staff created after email is configured get 2FA on automatically.
Existing users enable it from **Admin → Security**.

### Customer auth

| Property      | Value                                                                    |
| ------------- | ------------------------------------------------------------------------ |
| File          | `app/libs/auth/customer/index.server.js`                                 |
| Base path     | `/account/auth`                                                          |
| Cookie prefix | `bermooda_customer_`                                                     |
| Tables        | `Customer`, `CustomerSession`, `CustomerAccount`, `CustomerVerification` |
| Plugins       | none (twoFactor deferred)                                                |
| Callback URL  | `/account`                                                               |

Handles storefront customer logins. Uses better-auth's `modelName` option on
each table-level config block to redirect all DB operations to the `Customer*`
tables:

```js
user: {
  modelName: 'Customer';
}
session: {
  modelName: 'CustomerSession';
}
account: {
  modelName: 'CustomerAccount';
}
verification: {
  modelName: 'CustomerVerification';
}
```

better-auth has no `modelPrefix` shorthand on its database adapters; model
remapping is done per-entity via `BetterAuthDBOptions.modelName`.

> **Note:** Both instances use better-auth's Drizzle adapter (`drizzleAdapter`)
> on the app's `db`, each with only its own tables (`adminAuthSchema`,
> `customerAuthSchema`) from `app/libs/db/schema/`.

---

## Cookie layout

Each instance writes its own cookies, completely independent of the other. The
table below shows what appears in the browser after a successful login to each
instance.

| Cookie name                 | Set by            | Path scope         | Domain scope |
| --------------------------- | ----------------- | ------------------ | ------------ |
| `bermooda_admin_session`    | admin instance    | `/admin/`          | current host |
| `bermooda_customer_session` | customer instance | `/` (account-wide) | current host |

- The admin instance base path is `/admin/auth`, so better-auth scopes its
  cookies to `/admin/`.
- The customer instance base path is `/account/auth`, but storefront pages live
  across `/account/` and `/` — cookies are effectively scoped to the root path
  `/` so they are sent with all storefront requests.
- Because the cookie **names** differ (different prefix), there is no collision
  even when both cookies are present on the same domain.
- The two instances share **zero cookie state**: reading a `bermooda_admin_*`
  cookie in the customer middleware (or vice versa) is not possible — each
  middleware only asks its own better-auth instance to validate, which only
  reads cookies belonging to that prefix.

---

## Route handlers

```
any method  /admin/auth/*    app/routes/auth/admin/index.js     (adminAuth)
any method  /account/auth/*  app/routes/auth/customer/index.js  (customerAuth)
```

Each file is a thin Remix controller (`routes.auth.admin` /
`routes.auth.customer` in `app/routes.js`) that rate-limits, then hands the
request to the corresponding better-auth handler:

```js
import { createController } from 'remix/router';

import { adminAuthHandler } from '#/libs/auth/admin/index.server';
import { rateLimitMiddleware } from '#/libs/rate-limit.server';

import { routes } from '#/routes';

export default createController(routes.auth.admin, {
  middleware: [rateLimitMiddleware('auth')],
  actions: { index: adminAuthHandler },
});
```

`rateLimitMiddleware('auth')` applies the auth policy (20 requests/min per
IP+path). Every policy also has a total of five times its limit per IP over all
paths (`TOTAL_LIMIT_FACTOR`), so ids and tokens in paths don't add budget. The
client IP comes from `X-Forwarded-For` as far as `TRUST_PROXY`
allows, else from the socket (see the README's "Behind a reverse proxy").
`adminAuthHandler` / `customerAuthHandler` return the better-auth handler
response.

---

## Protecting routes

Every page is a Remix route and uses the middleware. Follow the pattern in the
nearest sibling route.

### Middleware (Remix routes)

Both are Remix router middleware (`(context, next)`); put them in a
controller's or action's `middleware`.

- **Admin routes** — `adminAuthMiddleware` from `#/libs/auth/admin/index.server`.
  Applies the `admin` rate limit (300 requests/min per IP+path; sign-in keeps
  the stricter `auth` policy), then verifies the session and redirects to
  `/admin/login` without one. On success it sets `adminAuthContext`, so the
  handler reads the current admin user with `context.get(adminAuthContext)`.

- **Customer routes** — `customerAuthMiddleware` from
  `#/libs/auth/customer/index.server`. Applies the `auth` rate limit, then
  verifies the session and redirects to `/account/login` without one. On
  success it sets `customerAuthContext`.

### Staff permissions

An admin user is an `admin`, who may do everything, or `staff`. What staff may
do is a list of permissions, `resource:action` (`products:write`), in
`#/core/rbac`: the rows of the `RolePermission` table, which the first start
fills from `DEFAULT_ROLE_PERMISSIONS` (`app/core/rbac/defaults.js`).

`ADMIN_ACCESS` (`app/ui/admin/access.js`) says which permissions each
signed-in admin page needs: `read` to open it, `write` to post to it.
`requireAccess` puts that check in front of every page of
`app/routes/admin/_signed-in-layout.js`. A user without the permission gets the
admin's 403 page. A page missing from the list is closed to everyone, and a
test fails (`app/routes/admin/permissions.test.js`), so **list every new admin
page**. Give it an existing resource where one fits: shops keep the permissions
they have stored, so staff never have a new one after an upgrade.

By default:

| Staff may                        | Pages                                                                                                                                                                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| view and change                  | products, categories, collections, subscription plans, inventory, import, pages, menus, reviews, orders, point of sale, quotes, returns, discounts, customers, companies, back in stock, wishlists, loyalty, marketing, channels |
| view only                        | dashboard, reports and CSV exports, audit log, customer groups, price lists, gift cards, themes, plugins and plugin admin pages                                                                                                  |
| not open                         | settings (admin users included), API keys and webhooks, scheduling exports                                                                                                                                                       |
| always open, whatever their role | security (their own two-factor sign-in)                                                                                                                                                                                          |

On a customer's page, issuing store credit needs `gift-cards:write`, erasing
the customer `customers:delete` (staff have neither) and the data export
`exports:read`.

Links follow the same list: the sidebar, the command palette and `NewLink`
leave out pages the user cannot open. In a page component,
`getAccess(handle)` returns `can(permission)` and `canOpen(href)`; use them to
hide what would be refused, not to protect it. A handler that needs more than
its page's permission for one intent checks
`context.get(AdminShellKey).can(…)` and returns `renderForbiddenPage(context)`
(see `app/routes/admin/customers/$id.js`).

There is no page to edit permissions yet. To give staff one more, add a row;
running servers pick it up within a minute:

```sql
INSERT INTO "RolePermission" (id, role, resource, action)
VALUES ('staff-price-lists-write', 'staff', 'price-lists', 'write');
```

`settings:manage` covers admin users and API keys, so whoever has it can do
everything an admin can.

**Admin users are invited** (Settings → Admin users). Nobody can sign up on the
admin instance, by password or with Google (`disableSignUp`). Only someone with
`settings:manage` changes roles, and the last admin cannot be demoted
(`LAST_ADMIN`).

### Cross-origin requests (CSRF)

The router rejects unsafe cross-origin browser requests (POST, PUT, PATCH,
DELETE) with `403` before any route runs (`crossOriginProtection()` in
`app/router.js`, Remix's `remix/middleware/cop`). A browser says where a
request comes from (`Sec-Fetch-Site`, or `Origin` in older browsers), so a form
or `fetch` on another site cannot post to the admin, cart, checkout or account
pages with the visitor's cookies; no CSRF token is needed in forms. Requests
without those headers (API clients, webhooks, `curl`) pass, and so do posts
from `baseUrl` (better-auth's trusted origins). `POST /webhooks/:provider`
and `POST /csp-reports` (Content Security Policy reports, which are only
logged) skip the check. Rejections are logged as `Cross-origin request rejected`.

### Customer account pages

- **Customer account** — the account middleware in
  `app/routes/storefront/account/_layout.js` calls `loadAccountLayout`
  (`#/core/storefront/layout.server`), which reads `getCustomerSession(request)`
  and redirects to `/account/login` without a session. Storefront sign-in,
  sign-up and password reset are server form actions
  (`#/core/storefront/account-auth.server`); no customer auth code runs in the
  browser.

---

## Client-side

There is no Better Auth browser client. Admin sign-in, password reset and
two-factor settings are server form actions (`app/routes/admin/*.js`), and the
two-factor sign-in page's island calls `/admin/auth/two-factor/*` with
`fetch`. Customers sign in with storefront server actions.

---

## Isolation guarantees

The two better-auth instances are completely independent JavaScript objects
created at module load time. Isolation is enforced at every layer:

**JavaScript-level isolation**

- `adminAuth` (from `admin.server.js`) and `customerAuth` (from
  `customer.server.js`) are separate object instances with separate internal
  state — no shared caches, no shared configuration, no shared in-memory data.

**Database-level isolation**

- Admin operations target the `User`, `Session`, `Account`, and
  `Verification` tables.
- Customer operations target `Customer`, `CustomerSession`,
  `CustomerAccount`, and `CustomerVerification` tables.
- There is no foreign-key or join relationship between the two model sets.
  A customer row can never be confused for a user row at the ORM level.

**Cookie-level isolation**

- `adminAuthMiddleware` calls `adminAuth.api.getSession({ headers })`, which
  only reads `bermooda_admin_*` cookies from the request.
- `customerAuthMiddleware` calls `customerAuth.api.getSession({ headers })`,
  which only reads `bermooda_customer_*` cookies.
- Presenting a valid `bermooda_customer_session` cookie to an admin-protected
  route returns no session — the admin middleware sees no matching cookie and
  redirects to `/admin/login`. The reverse is equally true.

**Simultaneous sessions**

A browser can hold both a `bermooda_admin_session` and a
`bermooda_customer_session` cookie at the same time (e.g. a staff member with
an admin tab open and a storefront tab open). The two sessions are independent
and do not interfere. Logging out of one instance does not touch the other.

---

## Smoke test

Two auth instances compile and their handlers respond at separate base paths.

```
# Admin auth — should return a JSON response (e.g. 404 from better-auth)
curl -I http://localhost:3000/admin/auth/get-session

# Customer auth — should return a JSON response (e.g. 404 from better-auth)
curl -I http://localhost:3000/account/auth/get-session
```

Both endpoints should be reachable (HTTP 200 or better-auth's own 404/401),
confirming the two instances are independently mounted.
