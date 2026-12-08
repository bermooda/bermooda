// app/ui/public/fetcher-form.jsx
// A form that submits in place, without navigating (React: `useFetcher`):
// it posts with fetch(), shows the action's `message` or `error` as a toast,
// and on success reloads the frame it is in so server-rendered data updates
// (React: revalidation). Without JavaScript it submits normally.
//
// The action answers JSON `{ message?, error? }` (any 2xx is success) or
// redirects; a redirect is followed as a navigation.
//
// The form renders its own submit button (`submitLabel`), which spins while
// the request is in flight: an island passed in `children` would be
// serialized as plain markup and lose its behavior.

import { clientEntry, navigate, on } from 'remix/component';

import { PendingButton } from '#/ui/public/pending-button.jsx';
import { showToast } from '#/ui/public/toast.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   action?: string,
 *   method?: 'get' | 'post',
 *   reload?: boolean,
 *   resetOnSuccess?: boolean,
 *   errorMessage?: string,
 *   submitLabel: string,
 *   submitVariant?: 'primary' | 'secondary' | 'ghost' | 'danger',
 *   submitClassName?: string,
 *   className?: string,
 *   children?: import('remix/component').RemixNode,
 * }>} handle `children`: the fields (no islands); `reload`: reload the
 *   frame after success (default true); `errorMessage`: the toast when the
 *   request fails without an `error`
 */
export const FetcherForm = clientEntry(
  import.meta.url,
  function FetcherForm(handle) {
    let pending = false;

    /**
     * @param {HTMLFormElement} form
     * @param {HTMLElement | null} submitter
     * @param {AbortSignal} signal
     */
    async function submit(form, submitter, signal) {
      const {
        reload = true,
        resetOnSuccess = false,
        errorMessage,
      } = handle.props;
      const method = (form.getAttribute('method') ?? 'get').toLowerCase();
      const body = new FormData(form, submitter);
      const url = new URL(form.action, window.location.href);
      /** @type {RequestInit} */
      const init = {
        method,
        signal,
        headers: { Accept: 'application/json' },
      };
      if (method === 'get') {
        url.search = new URLSearchParams(/** @type {any} */ (body)).toString();
      } else {
        init.body = body;
      }

      const response = await fetch(url, init);
      const data = response.headers
        .get('content-type')
        ?.includes('application/json')
        ? await response.json()
        : null;
      if (signal.aborted) return;

      if (!response.ok || data?.error) {
        showToast({
          type: 'error',
          title: data?.error ?? errorMessage ?? response.statusText,
        });
        throw new Error(data?.error ?? response.statusText);
      }
      if (response.redirected) {
        await navigate(response.url);
        return;
      }
      if (data?.message) showToast({ type: 'success', title: data.message });
      if (resetOnSuccess) form.reset();
      if (reload) await handle.frame.reload();
    }

    return () => {
      const {
        action,
        method = 'post',
        submitLabel,
        submitVariant,
        submitClassName,
        className,
        children,
      } = handle.props;
      return (
        <form
          action={action}
          method={method}
          className={className}
          data-pending={pending ? '' : undefined}
          mix={on('submit', (event, signal) => {
            event.preventDefault();
            const form = /** @type {HTMLFormElement} */ (event.currentTarget);
            const submitter = /** @type {SubmitEvent} */ (event).submitter;
            const finished = submit(form, submitter, signal);
            pending = true;
            handle.update();
            finished
              .catch(() => {})
              .finally(() => {
                if (signal.aborted) return;
                pending = false;
                handle.update();
              });
          })}
        >
          {children}
          <PendingButton
            pending={pending}
            variant={submitVariant}
            className={submitClassName}
          >
            {submitLabel}
          </PendingButton>
        </form>
      );
    };
  }
);
