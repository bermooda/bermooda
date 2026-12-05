# app/ui: Remix pages and the UI kit

Everything here is `remix/component` (this folder's `tsconfig.json` sets the
JSX runtime; React files must not live under it). React UI stays in
`app/components/` until its surface moves (see the
[migration plan](../../docs/superpowers/plans/2026-12-03-remix-v3-migration.md)).

| Path              | What                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `page.server.jsx` | `renderPage(context, page, options)`: a page inside `AppContext` and `Document`, as an HTML response.       |
| `document.jsx`    | `Document`, the `<html>` shell (port of `app/root.jsx`).                                                    |
| `app-context.jsx` | Per-request `t`, `locale`, `currency`, `formatPrice` and `colorMode`, read with `getT(handle)` and friends. |
| `error-page.jsx`  | `ErrorPage` and `NotFoundPage`.                                                                             |
| `public/`         | Browser-reachable modules: the entry (`entry.js`), islands and the UI kit. Served by `#/assets.server`.     |

## Rendering a page

```jsx
import { renderPage } from '#/ui/page.server';

export default createController(routes.admin.orders, {
  actions: {
    async index(context) {
      const orders = await listOrders();
      return renderPage(context, <OrdersPage orders={orders} />, {
        title: 'Orders',
      });
    },
  },
});
```

Surface middleware (storefront, admin) sets `AppContextKey` with
`createAppContextValue({ locale, messages, currency, colorMode })`. Without it
a page renders in English with an empty catalog and the color mode of the
`theme` cookie. Server components read the values in render:

```jsx
export function OrderTotal(handle) {
  return () => {
    const t = getT(handle);
    const formatPrice = getFormatPrice(handle);
    return (
      <p>
        {t('orders.total')}: {formatPrice(handle.props.cents)}
      </p>
    );
  };
}
```

## Islands

Only interactive pieces run in the browser. Everything else is server HTML
with no JavaScript.

- **Where:** an island is a `clientEntry(import.meta.url, function Name(handle) {…})`
  export in a `public/` folder. The asset server serves only `public/`
  folders (and denies `*.server.*` and tests), so every module an island
  imports must be in a `public/` folder too, or be an allowed package
  (`remix`, `@remix-run/ui`). Server modules (`#/core/*.server`, Prisma,
  settings) can never be imported from `public/`.
- **Props are serialized** into the page: plain data only (strings, numbers,
  booleans, arrays, plain objects). No functions, class instances or `Date`s.
- **No context across the boundary.** Each island hydrates as its own root and
  cannot read `AppContext`: pass translated labels and formatted prices as
  props (`label={t('orders.delete')}`).
- **Initial state comes from the request**, never from `window`, `document`
  or `localStorage` during render, or the hydrated output differs from the
  server's. Example: the color mode comes from the `theme` cookie
  (`getColorMode(handle)`); browser-only state is read in `handle.queueTask`
  or an event handler.
- **Progressive enhancement:** forms and links work without JavaScript
  (`<form method="post">`, `<a href>`); islands add pending states, dialogs,
  menus and the like on top.
- **Clickable rows:** instead of an island, give the row `role="link"`,
  `tabIndex={0}` and `data-href`. `public/entry.js` follows them on click and
  Enter/Space.
