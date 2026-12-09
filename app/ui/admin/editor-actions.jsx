// app/ui/admin/editor-actions.jsx
// The bottom bar of admin editors: an optional start item (a delete form),
// Cancel and the submit button of the editor form (the markup and class
// strings of the React editors). Without `submitLabel` the bar has only the
// cancel link (an editor that is done, such as a sent invite).

import { getT } from '#/ui/app-context.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   cancelHref: string,
 *   cancelLabel?: string,
 *   form: string,
 *   submitLabel?: string,
 *   start?: import('remix/component').RemixNode,
 * }>} handle `form` is the id of the editor form the button submits;
 *   `cancelLabel` defaults to "Cancel"; without `submitLabel`, no button
 */
export function EditorActions(handle) {
  return () => {
    const t = getT(handle);
    const { cancelHref, cancelLabel, form, submitLabel, start } = handle.props;
    return (
      <div className="mt-6 mb-6 flex items-center justify-between gap-x-6">
        {start ?? <span />}
        <div className="flex items-center gap-x-6">
          <a
            href={cancelHref}
            className="text-text text-sm/6 font-semibold transition-colors hover:opacity-80"
          >
            {cancelLabel ?? t('common.cancel')}
          </a>
          {submitLabel ? (
            <PendingButton form={form}>{submitLabel}</PendingButton>
          ) : null}
        </div>
      </div>
    );
  };
}

/**
 * The bottom bar of admin detail pages: a link back to the list.
 *
 * @param {import('remix/component').Handle<{ href: string, label: string }>} handle
 */
export function BackLink(handle) {
  return () => {
    const { href, label } = handle.props;
    return (
      <div className="mt-6 mb-6 flex items-center justify-between gap-x-6">
        <span />
        <a
          href={href}
          className="text-text text-sm/6 font-semibold transition-colors hover:opacity-80"
        >
          {label}
        </a>
      </div>
    );
  };
}
