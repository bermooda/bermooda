// app/ui/public/dialog.jsx
// A modal dialog over @remix-run/ui/dialog: focus trapping and return, Escape,
// outside clicks, scroll locking and an inert page, portaled to <body>. It
// shares @remix-run/ui's layer stack with menus, popovers and comboboxes, so
// those open above it (a native <dialog> would keep them below its top
// layer).
//
// The panel is the dialog surface. Style its enter and leave transitions with
// `starting:` (the state it enters from) and `data-[state=closed]:` (the
// state it leaves to): it stays shown until they finish.
//
// Use it inside an island: it opens and closes in the browser only.

import * as dialog from '@remix-run/ui/dialog';

/** The default dialog look, for callers that bring none. */
const BACKDROP =
  'bg-black/40 transition duration-300 starting:opacity-0 data-[state=closed]:opacity-0';
const PANEL =
  'border-border bg-surface inset-0 m-auto h-max max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-xl border p-6 shadow-lg transition duration-300 starting:scale-95 starting:opacity-0 data-[state=closed]:scale-95 data-[state=closed]:opacity-0';

/**
 * A controlled modal: render it with `open` and update `open` from
 * `onClose`, which Escape, a click outside the panel and `close()` call.
 *
 * @param {import('remix/component').Handle<{
 *   open: boolean,
 *   onClose: () => void,
 *   labelledBy?: string,
 *   label?: string,
 *   backdropClassName?: string,
 *   panelClassName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `labelledBy`: the id of the dialog's title, or `label`: its
 *   accessible name when it shows no title. The panel is
 *   `position: fixed`: `panelClassName` places it (`inset-0 m-auto` centers).
 */
export function Dialog(handle) {
  return () => {
    const {
      open,
      onClose,
      labelledBy,
      label,
      backdropClassName = BACKDROP,
      panelClassName = PANEL,
      children,
    } = handle.props;

    return (
      <dialog.Context
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <dialog.Portal>
          <div className={backdropClassName} mix={dialog.backdrop()} />
          <dialog.SurfaceContext>
            <div
              aria-labelledby={labelledBy}
              aria-label={label}
              className={panelClassName}
              mix={dialog.surface()}
            >
              {children}
            </div>
          </dialog.SurfaceContext>
        </dialog.Portal>
      </dialog.Context>
    );
  };
}
