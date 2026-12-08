// app/ui/public/confirm-form.jsx
// A form that asks before it submits (delete, archive, …): its submit opens
// a confirmation dialog, and Confirm submits it for real. Without JavaScript
// the form submits directly, so the action must not rely on the dialog.

import { clientEntry, on, ref } from 'remix/component';

import { Button } from '#/ui/public/button.jsx';
import { Dialog } from '#/ui/public/dialog.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   action?: string,
 *   method?: 'get' | 'post',
 *   title: string,
 *   message?: string,
 *   confirmLabel: string,
 *   cancelLabel: string,
 *   danger?: boolean,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `children`: the fields and the submit button
 */
export const ConfirmForm = clientEntry(
  import.meta.url,
  function ConfirmForm(handle) {
    let open = false;
    let confirmed = false;
    /** @type {HTMLFormElement | null} */
    let form = null;
    /** @type {HTMLElement | null} */
    let submitter = null;

    function close() {
      open = false;
      handle.update();
    }

    function confirm() {
      confirmed = true;
      close();
      form?.requestSubmit(
        submitter instanceof HTMLButtonElement ||
          submitter instanceof HTMLInputElement
          ? submitter
          : undefined
      );
    }

    return () => {
      const {
        action,
        method = 'post',
        title,
        message,
        confirmLabel,
        cancelLabel,
        danger = true,
        className,
        children,
      } = handle.props;
      const titleId = `${handle.id}-title`;
      return (
        <form
          action={action}
          method={method}
          className={className}
          mix={[
            ref((node) => {
              form = node;
            }),
            on('submit', (event) => {
              if (confirmed) {
                confirmed = false;
                return;
              }
              event.preventDefault();
              submitter = /** @type {SubmitEvent} */ (event).submitter;
              open = true;
              handle.update();
            }),
          ]}
        >
          {children}
          <Dialog open={open} onClose={close} labelledBy={titleId}>
            <h2 id={titleId} className="text-text text-base font-semibold">
              {title}
            </h2>
            {message ? (
              <p className="text-text-muted mt-2 text-sm">{message}</p>
            ) : null}
            <div className="mt-6 flex justify-end gap-3">
              <Button mix={on('click', close)}>{cancelLabel}</Button>
              <Button
                variant={danger ? 'danger' : 'primary'}
                mix={on('click', confirm)}
              >
                {confirmLabel}
              </Button>
            </div>
          </Dialog>
        </form>
      );
    };
  }
);
