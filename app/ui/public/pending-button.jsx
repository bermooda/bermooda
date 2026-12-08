// app/ui/public/pending-button.jsx
// A submit button that shows a spinner while its submission is in flight:
// the Remix successor of `ButtonSubmit` (React: `useNavigation().state ===
// 'submitting'`). It follows the submissions it starts as client navigations
// (`rmx:navigation`); `FetcherForm` renders one and sets `pending`.

import { clientEntry, on } from 'remix/component';

import { buttonClassName, Spinner } from '#/ui/public/button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   variant?: 'primary' | 'secondary' | 'ghost' | 'danger',
 *   className?: string,
 *   name?: string,
 *   value?: string,
 *   form?: string,
 *   formAction?: string,
 *   disabled?: boolean,
 *   pending?: boolean,
 *   spinner?: boolean,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `pending` forces the spinner (React: `loading`); `spinner:
 *   false` keeps the label and only disables the button while busy (React: a
 *   `Button` disabled during its submission)
 */
export const PendingButton = clientEntry(
  import.meta.url,
  function PendingButton(handle) {
    let pending = false;

    /**
     * @param {Promise<unknown>} finished
     * @param {AbortSignal} signal aborted by the next submission
     */
    async function follow(finished, signal) {
      pending = true;
      handle.update();
      try {
        await finished;
      } catch {
        // The form shows the error; the button only stops spinning.
      }
      if (signal.aborted) return;
      pending = false;
      handle.update();
    }

    return () => {
      const {
        variant = 'primary',
        className,
        name,
        value,
        form,
        formAction,
        disabled = false,
        spinner = true,
        children,
      } = handle.props;
      const busy = pending || Boolean(handle.props.pending);
      return (
        <button
          type="submit"
          name={name}
          value={value}
          form={form}
          formAction={formAction}
          disabled={disabled || busy}
          aria-busy={busy ? 'true' : undefined}
          className={buttonClassName(variant, className)}
          mix={on('rmx:navigation', (event, signal) =>
            follow(event.finished, signal)
          )}
        >
          {busy && spinner ? (
            <div className="flex h-6 items-center">
              <Spinner />
            </div>
          ) : (
            children
          )}
        </button>
      );
    };
  }
);
