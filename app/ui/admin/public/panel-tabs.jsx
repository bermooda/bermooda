// app/ui/admin/public/panel-tabs.jsx
// The tab bar of admin pages with sections (React: `Tabs` in
// app/components/admin/tabs.jsx, `underline` variant, same markup and
// classes). The sections are server-rendered next to the bar as
// `<div {...tabPanelProps(name, active)}>`, all but the active one `hidden`;
// picking a tab (click, arrow keys, Home, End) shows its section and hides
// the others.

import { clientEntry, on, ref } from 'remix/component';

import { moveTab } from '#/ui/admin/public/tab-keys.js';
import { cx } from '#/ui/public/cx.js';

/**
 * The attributes of the section `name` shows.
 *
 * @param {string} name
 * @param {string} active the section the server shows
 */
export function tabPanelProps(name, active) {
  return {
    'id': `tab-panel-${name}`,
    'role': 'tabpanel',
    'aria-labelledby': `tab-${name}`,
    'data-tab-panel': name,
    'hidden': name !== active,
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   tabs: Array<{ name: string, label: string }>,
 *   active: string,
 *   label: string,
 *   className?: string,
 * }>} handle `label`: the tab bar's accessible name;
 *   `active`: the section the server shows (after a form post, the one with
 *   the form)
 */
export const PanelTabs = clientEntry(
  import.meta.url,
  function PanelTabs(handle) {
    let active = handle.props.active;
    let serverActive = handle.props.active;
    /** @type {HTMLElement | null} */
    let bar = null;

    // Shows the active section. Runs after every render too: a re-render of
    // the page (after a save) restores the server's `hidden` attributes.
    function apply() {
      const scope = bar?.parentElement;
      if (!scope) return;
      for (const panel of scope.querySelectorAll(':scope > [data-tab-panel]')) {
        /** @type {HTMLElement} */ (panel).hidden =
          /** @type {HTMLElement} */ (panel).dataset.tabPanel !== active;
      }
    }

    return () => {
      const { tabs, label, className } = handle.props;
      // A new page from the server (after a save) shows its section.
      if (handle.props.active !== serverActive) {
        serverActive = handle.props.active;
        active = serverActive;
      }
      handle.queueTask(apply);

      return (
        <div
          className={cx(
            'border-border flex flex-wrap gap-1 border-b',
            className
          )}
          role="tablist"
          aria-label={label}
          mix={[
            ref((node) => {
              bar = node;
            }),
            on('keydown', moveTab),
          ]}
        >
          {tabs.map((tab) => (
            <button
              key={tab.name}
              type="button"
              role="tab"
              id={`tab-${tab.name}`}
              aria-controls={`tab-panel-${tab.name}`}
              aria-selected={active === tab.name ? 'true' : 'false'}
              tabIndex={active === tab.name ? 0 : -1}
              className={cx(
                'rounded-t-md px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-accent focus-visible:outline-2 focus-visible:-outline-offset-2',
                active === tab.name
                  ? 'border-accent text-accent border-b-2'
                  : 'text-text-muted hover:text-text'
              )}
              mix={on('click', () => {
                active = tab.name;
                handle.update();
              })}
            >
              {tab.label}
            </button>
          ))}
        </div>
      );
    };
  }
);
