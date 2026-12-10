// app/ui/public/menu.jsx
// Dropdown menus over @remix-run/ui/menu, with Headless UI's component names
// so ports stay mechanical. Map Headless UI's state variants in class strings
// to the attributes @remix-run/ui sets with
// scripts/codemods/headless-variants.mjs (the highlighted item gets
// `data-[highlighted=true]:`, the open button `aria-expanded:`), and
// `anchor` gap/offset to `offset`/`offsetX`.
//
// Use it inside an island: it opens and closes in the browser only.

import * as menu from '@remix-run/ui/menu';
import { navigate, on } from 'remix/component';

import { cx } from '#/ui/public/cx.js';

/**
 * One menu: a `MenuButton` and its `MenuItems`.
 *
 * @param {import('remix/component').Handle<{
 *   label: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `label`: the accessible name of the menu
 */
export function Menu(handle) {
  return () => (
    <menu.Context label={handle.props.label}>
      {handle.props.children}
    </menu.Context>
  );
}

/**
 * The button that opens the menu. `placement`, `offset` and `offsetX`
 * position the items (Headless UI: `anchor="bottom start"`, `--anchor-gap`,
 * `--anchor-offset`).
 *
 * @param {import('remix/component').Handle<{
 *   placement?: import('@remix-run/ui/anchor').AnchorOptions['placement'],
 *   offset?: number,
 *   offsetX?: number,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function MenuButton(handle) {
  return () => {
    const {
      placement = 'bottom-start',
      offset,
      offsetX,
      className,
      children,
      ...rest
    } = handle.props;
    return (
      <button
        type="button"
        {...rest}
        className={className}
        mix={menu.trigger({ placement, offset, offsetX })}
      >
        {children}
      </button>
    );
  };
}

/**
 * The floating panel with the items, portaled to `<body>` so no clipping or
 * transformed ancestor cuts it off. @remix-run/ui stacks it (`z-index`).
 *
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   listClassName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `className` styles the panel, `listClassName` the list in it
 */
export function MenuItems(handle) {
  return () => (
    <menu.Portal>
      <menu.PopoverContext>
        <div className={handle.props.className} mix={menu.popover()}>
          <div
            className={cx('focus:outline-hidden', handle.props.listClassName)}
            mix={menu.list()}
          >
            {handle.props.children}
          </div>
        </div>
      </menu.PopoverContext>
    </menu.Portal>
  );
}

/**
 * One item. With `href` it is a link, followed on click and on Enter or
 * Space; otherwise a button whose `onSelect` runs on selection.
 *
 * @param {import('remix/component').Handle<{
 *   name: string,
 *   href?: string,
 *   target?: string,
 *   rel?: string,
 *   disabled?: boolean,
 *   onSelect?: () => void,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `name` identifies the item in `MenuSelectEvent`s
 */
export function MenuItem(handle) {
  return () => {
    const { name, href, target, rel, disabled, onSelect, className, children } =
      handle.props;
    const select = menu.onMenuSelect(() => {
      if (href) follow(href, target);
      else onSelect?.();
    });

    if (href) {
      return (
        <a
          href={href}
          target={target}
          rel={rel}
          className={className}
          mix={[
            menu.item({ name, disabled }),
            select,
            // The select event follows the link, also for keyboard
            // selection; let the browser handle modified clicks.
            on('click', (event) => {
              if (!isModified(event)) event.preventDefault();
            }),
          ]}
        >
          {children}
        </a>
      );
    }
    return (
      <button
        type="button"
        disabled={disabled}
        className={className}
        mix={[menu.item({ name, disabled }), select]}
      >
        {children}
      </button>
    );
  };
}

/**
 * A line between groups of items.
 *
 * @param {import('remix/component').Handle<{ className?: string }>} handle
 */
export function MenuSeparator(handle) {
  return () => (
    <hr
      className={cx(
        'border-border -mx-0.75 my-1 block',
        handle.props.className
      )}
    />
  );
}

/** Listens for item selections on an ancestor (`MenuSelectEvent`). */
export const onMenuSelect = menu.onMenuSelect;

/**
 * @param {string} href
 * @param {string | undefined} target
 */
function follow(href, target) {
  if (target === '_blank') {
    window.open(href, '_blank', 'noopener,noreferrer');
    return;
  }
  const url = new URL(href, window.location.href);
  if (url.origin === window.location.origin) void navigate(url.href);
  else window.location.assign(url.href);
}

/** @param {MouseEvent} event */
function isModified(event) {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}
