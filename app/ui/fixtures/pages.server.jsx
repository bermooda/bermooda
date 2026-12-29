// app/ui/fixtures/pages.server.jsx
// The UI kit's dev fixture pages (/dev/ui, /dev/ui/:fixture; never mapped in
// production): one page per primitive, for trying them out and for
// `npm run visual:ui`, which screenshots and drives them.

import { EditorFormPage } from '#/ui/fixtures/editor-form-page.jsx';
import {
  CATEGORIES,
  DEFAULT_VALUES,
  INVALID_VALUES,
  readEditorForm,
  STATUSES,
  validateEditorForm,
} from '#/ui/fixtures/editor-form.js';
import {
  ComboboxDemo,
  DialogDemo,
  MenuDemo,
  PopoverDemo,
  TabsDemo,
  ToastDemo,
} from '#/ui/fixtures/public/demos.jsx';
import { renderPage } from '#/ui/page.server.jsx';
import { Button, Spinner } from '#/ui/public/button.jsx';
import { ConfirmForm } from '#/ui/public/confirm-form.jsx';
import { FetcherForm } from '#/ui/public/fetcher-form.jsx';
import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';
import * as outline24 from '#/ui/public/icons/outline-24.js';
import * as solid20 from '#/ui/public/icons/solid-20.js';
import * as solid24 from '#/ui/public/icons/solid-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';
import { SortableList } from '#/ui/public/sortable-list.jsx';
import { Toaster } from '#/ui/public/toast.jsx';

/**
 * @typedef {object} Fixture
 * @property {string} title
 * @property {(url: URL) => import('remix/component').RemixNode | Promise<import('remix/component').RemixNode>} page
 * @property {(context: import('remix/router').RequestContext) => Promise<Response>} [action]
 */

const SORTABLE_ITEMS = [
  { id: 'hero', label: 'Hero banner' },
  { id: 'featured', label: 'Featured products' },
  { id: 'collections', label: 'Collections' },
  { id: 'newsletter', label: 'Newsletter sign-up' },
];

const SORTABLE_LABELS = {
  grip: 'Drag to reorder',
  grabbed: '{item} picked up, position {position} of {total}',
  moved: '{item} moved to position {position} of {total}',
  dropped: '{item} dropped at position {position} of {total}',
  cancelled: 'Reorder cancelled, {item} returned to position {position}',
};

/** @type {Record<string, Fixture>} */
export const FIXTURES = {
  'buttons': {
    title: 'Buttons',
    page: () => (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">Primary</Button>
          <Button>Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" disabled>
            Disabled
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PendingButton>Save</PendingButton>
          <PendingButton pending>Save</PendingButton>
          <Spinner className="text-accent" />
        </div>
      </div>
    ),
  },

  'icons': {
    title: 'Icons',
    page: () => (
      <div className="space-y-8">
        {[
          ['24/outline', outline24, 'size-6'],
          ['24/solid', solid24, 'size-6'],
          ['20/solid', solid20, 'size-5'],
        ].map(([set, icons, size]) => (
          <section key={set} className="space-y-3">
            <h2 className="text-text text-sm font-semibold">{set}</h2>
            <ul className="text-text grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
              {Object.entries(icons).map(([name, Icon]) => (
                <li
                  key={name}
                  className="text-text-muted flex items-center gap-2 text-xs"
                >
                  <Icon className={`${size} text-text shrink-0`} />
                  <span className="truncate">{name.replace(/Icon$/, '')}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    ),
  },

  'dialog': { title: 'Dialog', page: () => <DialogDemo /> },

  'menu': {
    title: 'Menu',
    page: (url) => (
      <div className="space-y-4">
        <MenuDemo />
        {url.searchParams.has('visited') ? (
          <p data-demo="menu-visited" className="text-text text-sm">
            Visited: {url.searchParams.get('visited')}
          </p>
        ) : null}
      </div>
    ),
  },

  'popover': { title: 'Popover', page: () => <PopoverDemo /> },

  'combobox': {
    title: 'Combobox',
    page: () => <ComboboxDemo options={CATEGORIES} defaultValue="knitwear" />,
  },

  'tabs': { title: 'Tabs', page: () => <TabsDemo /> },

  'toast': {
    title: 'Toast',
    page: (url) => (
      <div className="space-y-4">
        <ToastDemo />
        {url.searchParams.has('server') ? (
          <Toaster
            label="Notifications"
            dismissLabel="Dismiss"
            toasts={[{ type: 'success', title: 'Shown by the server' }]}
          />
        ) : (
          <Toaster label="Notifications" dismissLabel="Dismiss" />
        )}
      </div>
    ),
  },

  'sortable': {
    title: 'Sortable list',
    page: (url) => (
      <form method="post" className="max-w-md space-y-4">
        <SortableList
          name="order"
          items={SORTABLE_ITEMS.map((item) => ({
            id: item.id,
            content: <span className="text-text text-sm">{item.label}</span>,
          }))}
          itemLabels={Object.fromEntries(
            SORTABLE_ITEMS.map((item) => [item.id, item.label])
          )}
          labels={SORTABLE_LABELS}
          className="border-border bg-surface divide-border divide-y rounded-xl border"
          itemClassName="px-3 py-2"
        />
        <Button type="submit">Save order</Button>
        {url.searchParams.has('order') ? (
          <p data-demo="sortable-saved" className="text-text-muted text-sm">
            {url.searchParams.get('order')}
          </p>
        ) : null}
      </form>
    ),
    async action(context) {
      const form = await context.request.formData();
      const order = form.getAll('order').join(',');
      return redirect(`/dev/ui/sortable?order=${encodeURIComponent(order)}`);
    },
  },

  'forms': {
    title: 'Form islands',
    page: (url) => (
      <div className="max-w-md space-y-10">
        <section className="space-y-3">
          <h2 className="text-text text-sm font-semibold">ConfirmForm</h2>
          <ConfirmForm
            title="Delete product?"
            message="This cannot be undone."
            confirmLabel="Delete"
            cancelLabel="Cancel"
          >
            <input type="hidden" name="intent" value="delete" />
            <Button type="submit" variant="danger" data-demo="confirm-submit">
              Delete
            </Button>
          </ConfirmForm>
          {url.searchParams.has('done') ? (
            <p data-demo="confirm-done" className="text-text-muted text-sm">
              Done: {url.searchParams.get('done')}
            </p>
          ) : null}
        </section>
        <section className="space-y-3">
          <h2 className="text-text text-sm font-semibold">FetcherForm</h2>
          <FetcherForm
            resetOnSuccess
            submitLabel="Add"
            className="flex items-end gap-3"
          >
            <input type="hidden" name="intent" value="note" />
            <Field label="Note" htmlFor="note" className="flex-1">
              <Input id="note" name="note" />
            </Field>
          </FetcherForm>
          <p data-demo="fetcher-count" className="text-text-muted text-sm">
            Notes: {notes.length}
          </p>
        </section>
        <Toaster label="Notifications" dismissLabel="Dismiss" />
      </div>
    ),
    async action(context) {
      const form = await context.request.formData();
      if (form.get('intent') === 'delete') {
        return redirect('/dev/ui/forms?done=delete');
      }
      // Slow enough for the pending state to show.
      await new Promise((resolve) => setTimeout(resolve, 400));
      const note = String(form.get('note') ?? '').trim();
      if (!note)
        return Response.json({ error: 'Enter a note.' }, { status: 400 });
      notes.push(note);
      return Response.json({ message: `Added “${note}”.` });
    },
  },

  'controls': {
    title: 'Form controls',
    page: () => (
      <div className="grid max-w-xl grid-cols-1 gap-6 sm:grid-cols-2">
        <Field label="Name" htmlFor="name" hint="As shown to customers.">
          <Input id="name" name="name" placeholder="Linen shirt" />
        </Field>
        <Field label="SKU" htmlFor="sku" error="This SKU is already used.">
          <Input
            id="sku"
            name="sku"
            defaultValue="LS-001"
            aria-invalid="true"
          />
        </Field>
        <Field label="Status" htmlFor="status">
          <Select id="status" name="status" defaultValue="active">
            {STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Disabled" htmlFor="disabled">
          <Input id="disabled" defaultValue="Read only" disabled />
        </Field>
        <Field label="Notes" htmlFor="notes" className="sm:col-span-2">
          <Textarea id="notes" name="notes" rows={3} />
        </Field>
      </div>
    ),
  },

  'editor-form': {
    title: 'Editor form',
    page: (url) => {
      const state = url.searchParams.get('state');
      const values = state === 'errors' ? INVALID_VALUES : DEFAULT_VALUES;
      return (
        <EditorFormPage
          values={values}
          errors={state === 'errors' ? validateEditorForm(values) : {}}
          pending={state === 'pending'}
          saved={url.searchParams.has('saved')}
        />
      );
    },
    async action(context) {
      const values = readEditorForm(await context.request.formData());
      const errors = validateEditorForm(values);
      if (Object.keys(errors).length > 0) {
        return renderFixturePage(
          context,
          'editor-form',
          <EditorFormPage values={values} errors={errors} />,
          400
        );
      }
      return redirect('/dev/ui/editor-form?saved');
    },
  },
};

/** Notes added on the forms fixture (in memory, per server). */
const notes = [];

/** @param {string} location */
function redirect(location) {
  return new Response(null, { status: 303, headers: { Location: location } });
}

/**
 * @param {import('remix/router').RequestContext} context
 * @param {string} slug
 * @param {import('remix/component').RemixNode} body
 * @param {number} [status]
 */
function renderFixturePage(context, slug, body, status = 200) {
  const title = FIXTURES[slug]?.title ?? 'UI kit';
  return renderPage(
    context,
    <div className="mx-auto max-w-5xl px-6 py-10">
      <header>
        <nav className="text-text-muted mb-6 text-sm">
          <a href="/dev/ui" className="hover:text-text">
            UI kit
          </a>
          {slug ? ` / ${title}` : null}
        </nav>
        <h1 className="text-text mb-8 text-2xl font-semibold">{title}</h1>
      </header>
      <main data-fixture={slug}>{body}</main>
    </div>,
    { status, title: `${title} · UI kit`, bodyClass: 'bg-bg min-h-screen' }
  );
}

/** GET /dev/ui: the list of fixtures. */
export function renderFixtureIndex(context) {
  return renderFixturePage(
    context,
    '',
    <ul className="space-y-2">
      {Object.entries(FIXTURES).map(([slug, fixture]) => (
        <li key={slug}>
          <a
            href={`/dev/ui/${slug}`}
            className="text-accent text-sm hover:underline"
          >
            {fixture.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * GET /dev/ui/:fixture
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string} slug
 */
export async function renderFixture(context, slug) {
  const fixture = FIXTURES[slug];
  if (!fixture) return null;
  const url = new URL(context.request.url);
  return renderFixturePage(context, slug, await fixture.page(url));
}

/**
 * POST /dev/ui/:fixture
 *
 * @param {import('remix/router').RequestContext} context
 * @param {string} slug
 * @returns {Promise<Response | null>} null when the fixture has no action
 */
export async function runFixtureAction(context, slug) {
  const fixture = FIXTURES[slug];
  return fixture?.action ? fixture.action(context) : null;
}
