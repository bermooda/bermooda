// app/ui/admin/public/locale-tabs.jsx
// The locale pills of admin editors (React: `LocaleTabs` over the admin
// `Tabs` with the `pills` variant, same markup and classes). The fields of
// each locale are server-rendered in the form as panels,
// `<div {...localePanelProps(locale)}>`, all but the active one with the
// `hidden` class; picking a locale (click, arrow keys, Home, End) shows its
// panel and hides the others.
//
// `exclusive`: the locales share field names (the page editor posts one
// locale at a time), so the controls of hidden panels are disabled and only
// the active locale is posted. Render them disabled on the server too.
//
// `shownClass`: a class the shown panel carries in place of `hidden` (the
// product editor's panels are `block` or `hidden`).

import { clientEntry, on, ref } from 'remix/component';

import { moveTab } from '#/ui/admin/public/tab-keys.js';
import { cx } from '#/ui/public/cx.js';

const CONTROLS = 'input, select, textarea, button';

/**
 * The attributes of the panel with the fields of `locale`.
 *
 * @param {string} locale
 */
export function localePanelProps(locale) {
  return {
    'id': `locale-panel-${locale}`,
    'role': 'tabpanel',
    'aria-labelledby': `locale-tab-${locale}`,
    'data-locale-panel': locale,
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   locales: string[],
 *   active: string,
 *   label: string,
 *   exclusive?: boolean,
 *   shownClass?: string,
 * }>} handle `label`: the tab bar's accessible name;
 *   `active`: the locale shown first (the server's panels match it)
 */
export const LocaleTabs = clientEntry(
  import.meta.url,
  function LocaleTabs(handle) {
    let active = handle.props.active;
    let serverActive = handle.props.active;
    /** @type {HTMLElement | null} */
    let bar = null;

    // Shows the active locale's panels in the bar's form. Runs after every
    // render too: a re-render of the page (after a save) restores the
    // server's classes on the panels.
    function apply() {
      const scope = bar?.closest('form') ?? bar?.ownerDocument;
      if (!scope) return;
      for (const panel of scope.querySelectorAll('[data-locale-panel]')) {
        const shown =
          /** @type {HTMLElement} */ (panel).dataset.localePanel === active;
        panel.classList.toggle('hidden', !shown);
        if (handle.props.shownClass) {
          panel.classList.toggle(handle.props.shownClass, shown);
        }
        if (handle.props.exclusive) {
          for (const control of panel.querySelectorAll(CONTROLS)) {
            /** @type {HTMLInputElement} */ (control).disabled = !shown;
          }
        }
      }
    }

    return () => {
      const { locales, label } = handle.props;
      // A new page from the server (after a save) shows its locale.
      if (handle.props.active !== serverActive) {
        serverActive = handle.props.active;
        active = serverActive;
      }
      handle.queueTask(apply);

      return (
        <div
          className="bg-surface-2 inline-flex flex-wrap gap-1 rounded-lg p-1"
          role="tablist"
          aria-label={label}
          mix={[
            ref((node) => {
              bar = node;
            }),
            on('keydown', moveTab),
          ]}
        >
          {locales.map((locale) => (
            <button
              key={locale}
              type="button"
              role="tab"
              id={`locale-tab-${locale}`}
              aria-controls={`locale-panel-${locale}`}
              aria-selected={active === locale ? 'true' : 'false'}
              tabIndex={active === locale ? 0 : -1}
              className={cx(
                'rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-accent focus-visible:outline-2 focus-visible:-outline-offset-2',
                active === locale
                  ? 'bg-surface text-text shadow-xs'
                  : 'text-text-muted hover:text-text'
              )}
              mix={on('click', () => {
                active = locale;
                handle.update();
              })}
            >
              {locale.toUpperCase()}
            </button>
          ))}
        </div>
      );
    };
  }
);
