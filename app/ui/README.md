# app/ui: Remix pages and the UI kit

Everything here is `remix/component` (the root `tsconfig.json` sets the JSX
runtime for all of `app/`).

| Path              | What                                                                                                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `page.server.jsx` | `renderPage(context, page, options)`: a page inside `AppContext` and `Document`, as an HTML response.       |
| `document.jsx`    | `Document`, the `<html>` shell (port of `app/root.jsx`).                                                    |
| `app-context.jsx` | Per-request `t`, `locale`, `currency`, `formatPrice` and `colorMode`, read with `getT(handle)` and friends. |
| `error-page.jsx`  | `ErrorPage` and `NotFoundPage`.                                                                             |
| `admin/`          | Admin pages moved to Remix (Phase 5), the admin shell and the admin list components (table, pagination, …). |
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
  (`remix`, `@remix-run/ui`). Server modules (`#/core/*.server`, the database,
  settings) can never be imported from `public/`.
- **Props are serialized** into the page: plain data only (strings, numbers,
  booleans, arrays, plain objects). No functions, class instances or `Date`s.
- **Server markup can be a prop** (`children`, `panels`), but only plain
  elements: no mixins other than `css()`, and **no islands**. An island inside
  another island's props is serialized as its bare markup and loses its
  behavior (and its `on()` mixins break hydration). Render it inside the
  island instead, as `FetcherForm` does with its `PendingButton`.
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
- **Clickable rows:** instead of an island, give the row `data-href`;
  `public/entry.js` follows it on click. Put a link to the same page in the
  row for keyboard and screen reader users, and no `role` on the `<tr>`: it
  would take the row out of the table.

## Accessibility

- **After a client navigation** `public/navigation-feedback.js` does what a
  page load would: after a form submission it focuses the first
  `aria-invalid="true"` field or `role="alert"` message in `<main>`, or
  announces the `role="status"` message; on another page it announces the
  title. Give messages one of these roles (`ErrorAlert` and `SuccessAlert`
  have them).
- **Page titles:** `renderAdminPage` names a page after its sidebar section.
  Pass `heading` (a string or `(t) => string`) for a page inside a section
  ("New gift card — Gift cards"), or a whole `title`.
- **Fields:** `Field` with `htmlFor` ties its label, error and hint to the
  `Input`, `Textarea` or `Select` with that id. Without `htmlFor` it is a
  named group, for checkboxes and other sets of controls. Islands in a field
  do not see it: pass them a label.
- **Tab bars** (`PanelTabs`, `LocaleTabs`) take a `label` and move with the
  arrow keys; spread `tabPanelProps(name, active)` / `localePanelProps(locale)`
  on the panels.
- **Tables and code that scroll sideways** need a name to be reachable by
  keyboard: `<Table scrollLabel="…">`, or `scrollRegionProps(label)`.
- **Colors:** text tokens keep 4.5:1 on every surface and on their own tint
  (`app/styles/contrast.test.js`). `text-text-muted/70` and the like do not.
- `app/routes/admin/accessibility.test.js` checks the HTML of every admin page
  without URL params for titles, landmarks, headings, labels and ids.

## UI kit (`public/`)

| Module               | What                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `cx.js`              | Class names: `cx('a', cond && 'b', ['c'])`.                                                                         |
| `icons/*`            | Heroicons (`outline-24`, `solid-24`, `solid-20`), generated by `npm run icons:generate` from the icons `app/` uses. |
| `button.jsx`         | `Button`, `buttonClassName(variant)`, `Spinner`: the classes of `components/ui/button.jsx`.                         |
| `form.jsx`           | `Field`, `Input`, `Textarea`, `Select`, `controlClassName`: the admin form controls.                                |
| `dialog.jsx`         | `Dialog`: a controlled modal over `@remix-run/ui/dialog`, portaled to `<body>` in the popups' layer stack.          |
| `menu.jsx`           | `Menu`, `MenuButton`, `MenuItems`, `MenuItem` (`href` or `onSelect`), `MenuSeparator` over `@remix-run/ui/menu`.    |
| `popover.jsx`        | `Popover`, `PopoverButton`, `PopoverPanel`, `closePopover(handle)` over `@remix-run/ui/popover`.                    |
| `tabs.jsx`           | `Tabs`, `TabList`, `Tab`, `TabPanel` over `@remix-run/ui/tabs`.                                                     |
| `combobox.jsx`       | `Combobox` (options, `name`, `defaultValue`) over `@remix-run/ui/combobox`; filters by prefix.                      |
| `toast.jsx`          | `showToast()` from any island, the `Toaster` island once per page (`toasts` from the server).                       |
| `pending-button.jsx` | `PendingButton` island: spins while its form's navigation is in flight (React: `ButtonSubmit`).                     |
| `confirm-form.jsx`   | `ConfirmForm` island: asks in a dialog before submitting.                                                           |
| `fetcher-form.jsx`   | `FetcherForm` island: submits in place, toasts `{ message }`/`{ error }`, reloads the frame (React: `useFetcher`).  |
| `sortable-list.jsx`  | `SortableList` island: pointer and keyboard reordering, announced, posted as one field per row (React: `@dnd-kit`). |

Menus, popovers, tabs, comboboxes and dialogs need the browser: use them
inside an island. `@remix-run/ui` styles state with ARIA attributes and
`data-highlighted`, not Headless UI's `data-*` variants; map class strings
with `node scripts/codemods/headless-variants.mjs <files> --write`
(`data-focus:` → `data-[highlighted=true]:`, `data-active:`/`data-open:` →
`aria-expanded:`, …).

### Fixtures and visual tests

Every primitive has a fixture page at `/dev/ui` (`fixtures/`, not served in
production), including an editor form (locale tabs, validation errors, the
pending state). With `npm run dev:server` running:

```sh
npm run visual:ui -- check      # drives every primitive in Chromium
npm run visual:ui -- capture --out artifacts/ui-visual/baseline
npm run visual:ui -- compare artifacts/ui-visual/baseline artifacts/ui-visual/candidate
```
