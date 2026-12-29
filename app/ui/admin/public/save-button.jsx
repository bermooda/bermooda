// app/ui/admin/public/save-button.jsx
// The save button of the settings sections (React: `SaveButton` in
// app/components/admin/settings/shared.jsx, same markup and classes): it
// reads "Saving…" while its form posts, and the re-rendered page marks the
// section saved or shows its error.

import { clientEntry, on } from 'remix/component';

import { buttonClassName } from '#/ui/public/button.jsx';
import { CheckIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   label: string,
 *   savingLabel: string,
 *   savedLabel: string,
 *   saved?: boolean,
 *   error?: string | null,
 * }>} handle `saved` / `error`: the result of this section's last post
 */
export const SaveButton = clientEntry(
  import.meta.url,
  function SaveButton(handle) {
    let busy = false;

    /**
     * @param {Promise<unknown>} finished
     * @param {AbortSignal} signal aborted by the next submission
     */
    async function follow(finished, signal) {
      busy = true;
      handle.update();
      try {
        await finished;
      } catch {
        // The page keeps its last state; the button only stops saving.
      }
      if (signal.aborted) return;
      busy = false;
      handle.update();
    }

    return () => {
      const { label, savingLabel, savedLabel, saved, error } = handle.props;
      return (
        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className={buttonClassName('primary')}
            mix={on('rmx:navigation', (event, signal) =>
              follow(event.finished, signal)
            )}
          >
            {busy ? savingLabel : label}
          </button>
          {!busy && saved ? (
            <span
              role="status"
              className="text-success flex items-center gap-1 text-sm"
            >
              <CheckIcon className="h-4 w-4" />
              {savedLabel}
            </span>
          ) : null}
          {!busy && error ? (
            <span role="alert" className="text-danger text-sm">
              {error}
            </span>
          ) : null}
        </div>
      );
    };
  }
);
