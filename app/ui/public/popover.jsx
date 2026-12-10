// app/ui/public/popover.jsx
// Anchored, dismissible panels over @remix-run/ui/popover, shaped like
// Headless UI's Popover: the component owns its open state, PopoverButton
// toggles it, Escape and outside clicks close it.
//
// Use it inside an island: it opens and closes in the browser only.

import * as popover from '@remix-run/ui/popover';
import { on } from 'remix/component';

/**
 * @typedef {object} PopoverState
 * @property {boolean} open
 * @property {() => void} toggle
 * @property {() => void} close
 */

/**
 * One popover: a `PopoverButton` and its `PopoverPanel`.
 *
 * @param {import('remix/component').Handle<{
 *   children?: import('remix/component').RemixNode,
 * }, PopoverState>} handle
 */
export function Popover(handle) {
  /** @type {PopoverState} */
  const state = {
    open: false,
    toggle() {
      state.open = !state.open;
      handle.update();
    },
    close() {
      if (!state.open) return;
      state.open = false;
      handle.update();
    },
  };
  handle.context.set(state);

  return () => <popover.Context>{handle.props.children}</popover.Context>;
}

/**
 * The button that opens and closes the panel; focus returns to it on close.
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
export function PopoverButton(handle) {
  return () => {
    const state = handle.context.get(Popover);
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
        aria-expanded={state.open ? 'true' : 'false'}
        className={className}
        mix={[
          popover.anchor({ placement, offset, offsetX }),
          popover.focusOnHide(),
          on('click', state.toggle),
          // Escape closes it while focus is still on the button, too.
          on('keydown', (event) => {
            if (event.key !== 'Escape' || !state.open) return;
            event.preventDefault();
            state.close();
          }),
        ]}
      >
        {children}
      </button>
    );
  };
}

/**
 * The floating panel, portaled to `<body>` so no clipping or transformed
 * ancestor cuts it off. @remix-run/ui stacks it (`z-index`).
 *
 * @param {import('remix/component').Handle<{
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 *   [attribute: string]: unknown,
 * }>} handle
 */
export function PopoverPanel(handle) {
  return () => {
    const state = handle.context.get(Popover);
    const { className, children, ...rest } = handle.props;
    return (
      <popover.Portal>
        <popover.SurfaceContext>
          <div
            {...rest}
            className={className}
            mix={popover.surface({ open: state.open, onHide: state.close })}
          >
            {children}
          </div>
        </popover.SurfaceContext>
      </popover.Portal>
    );
  };
}

/**
 * Closes the surrounding popover (for a "Done" button in the panel).
 *
 * @param {import('remix/component').Handle<any>} handle a component inside
 *   the `Popover`
 */
export function closePopover(handle) {
  handle.context.get(Popover)?.close();
}
