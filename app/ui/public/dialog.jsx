// app/ui/public/dialog.jsx
// A modal dialog on the native <dialog> element (@remix-run/ui has none):
// showModal() gives the top layer, focus trapping and Escape. The enter and
// leave transitions use the `data-closed` variant, as Headless UI's
// Transition did, so its class strings carry over.
//
// Use it inside an island: it opens and closes in the browser only.

import { on, ref } from 'remix/component';

import { cx } from '#/ui/public/cx.js';

/** Headless UI's default dialog look, for callers that bring none. */
const BACKDROP =
  'fixed inset-0 bg-black/40 transition duration-300 data-closed:opacity-0';
const CONTAINER = 'fixed inset-0 flex items-center justify-center p-4';
const PANEL =
  'border-border bg-surface w-full max-w-md rounded-xl border p-6 shadow-lg transition duration-300 data-closed:scale-95 data-closed:opacity-0';

/**
 * A controlled modal: render it with `open` and update `open` from
 * `onClose`, which Escape, a click outside the panel and `close()` call.
 *
 * @param {import('remix/component').Handle<{
 *   open: boolean,
 *   onClose: () => void,
 *   labelledBy?: string,
 *   className?: string,
 *   backdropClassName?: string,
 *   containerClassName?: string,
 *   panelClassName?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `labelledBy`: the id of the dialog's title
 */
export function Dialog(handle) {
  /** @type {HTMLDialogElement | null} */
  let dialog = null;
  /** @type {HTMLElement | null} */
  let panel = null;
  // `data-closed` is set while the dialog is hidden or animating out.
  let closed = true;
  let closeTimer = 0;

  function sync() {
    if (!dialog) return;
    if (handle.props.open && !dialog.open) {
      clearTimeout(closeTimer);
      dialog.showModal();
      // One frame with data-closed, so the enter transition runs.
      requestAnimationFrame(() => {
        closed = false;
        handle.update();
      });
    } else if (!handle.props.open && dialog.open && !closed) {
      closed = true;
      handle.update();
      closeTimer = window.setTimeout(
        () => dialog?.close(),
        transitionMs(panel)
      );
    }
  }

  handle.signal.addEventListener('abort', () => clearTimeout(closeTimer));

  return () => {
    const {
      onClose,
      labelledBy,
      className,
      backdropClassName = BACKDROP,
      containerClassName = CONTAINER,
      panelClassName = PANEL,
      children,
    } = handle.props;
    handle.queueTask(sync);
    const dataClosed = closed ? '' : undefined;

    return (
      <dialog
        aria-labelledby={labelledBy}
        className={cx(
          'm-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-transparent',
          className
        )}
        mix={[
          ref((node) => {
            dialog = node;
          }),
          on('cancel', (event) => {
            event.preventDefault();
            onClose();
          }),
        ]}
      >
        <div className={backdropClassName} data-closed={dataClosed} />
        <div
          className={containerClassName}
          mix={on('click', (event) => {
            if (event.target === event.currentTarget) onClose();
          })}
        >
          <div
            className={panelClassName}
            data-closed={dataClosed}
            mix={ref((node) => {
              panel = node;
            })}
          >
            {children}
          </div>
        </div>
      </dialog>
    );
  };
}

/**
 * The longest transition of `node` in milliseconds (0 when it has none or
 * the user prefers reduced motion).
 *
 * @param {HTMLElement | null} node
 */
function transitionMs(node) {
  if (!node) return 0;
  const style = getComputedStyle(node);
  const durations = style.transitionDuration.split(',');
  const delays = style.transitionDelay.split(',');
  let longest = 0;
  durations.forEach((duration, i) => {
    const total =
      parseFloat(duration) + parseFloat(delays[i % delays.length] ?? '0');
    if (total > longest) longest = total;
  });
  return longest * 1000;
}
