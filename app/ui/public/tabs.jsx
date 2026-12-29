// app/ui/public/tabs.jsx
// Tabs over @remix-run/ui/tabs: arrow keys, Home/End, ids and aria wiring.
// The selected tab has `aria-selected="true"` and inactive panels
// `data-state="inactive"` (plus `hidden`), so style with `aria-selected:`.
//
// Use it inside an island to switch panels in the browser. Server-rendered,
// it shows the default tab and its panel.

import * as tabs from '@remix-run/ui/tabs';

import { cx } from '#/ui/public/cx.js';

/**
 * @param {import('remix/component').Handle<{
 *   defaultTab?: string,
 *   activeTab?: string,
 *   onChange?: (tab: string) => void,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `activeTab` + `onChange` control the tabs; `defaultTab` alone
 *   leaves them to themselves (the first tab when neither is set)
 */
export function Tabs(handle) {
  return () => {
    const { defaultTab, activeTab, onChange, className, children } =
      handle.props;
    return (
      <tabs.Context
        defaultActiveTab={defaultTab}
        activeTab={activeTab}
        onActiveTabChange={onChange}
      >
        <div className={className} mix={tabs.root()}>
          {children}
        </div>
      </tabs.Context>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   label?: string,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `label`: the accessible name of the tab list
 */
export function TabList(handle) {
  return () => (
    <div
      aria-label={handle.props.label}
      className={handle.props.className}
      mix={tabs.list()}
    >
      {handle.props.children}
    </div>
  );
}

/**
 * @param {import('remix/component').Handle<{
 *   name: string,
 *   disabled?: boolean,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function Tab(handle) {
  return () => {
    const { name, disabled, className, children } = handle.props;
    return (
      <button
        type="button"
        className={cx(
          'focus-visible:outline-accent focus-visible:outline-2 focus-visible:-outline-offset-2',
          className
        )}
        mix={tabs.tab({ name, disabled })}
      >
        {children}
      </button>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   name: string,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
export function TabPanel(handle) {
  return () => (
    <div
      className={handle.props.className}
      mix={tabs.panel({ name: handle.props.name })}
    >
      {handle.props.children}
    </div>
  );
}

/** Listens for tab changes on an ancestor (`TabsChangeEvent`). */
export const onTabsChange = tabs.onTabsChange;
