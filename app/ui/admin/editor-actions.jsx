// app/ui/admin/editor-actions.jsx
// The bottom bar of admin editors: an optional start item (a delete form),
// Cancel and the submit button of the editor form (the markup and class
// strings of the React editors).

import { adminLinkProps } from '#/ui/admin/remix-paths';
import { getT } from '#/ui/app-context';
import { PendingButton } from '#/ui/public/pending-button';

/**
 * @param {import('remix/component').Handle<{
 *   cancelHref: string,
 *   form: string,
 *   submitLabel: string,
 *   start?: import('remix/component').RemixNode,
 * }>} handle `form` is the id of the editor form the button submits
 */
export function EditorActions(handle) {
  return () => {
    const t = getT(handle);
    const { cancelHref, form, submitLabel, start } = handle.props;
    return (
      <div className="mt-6 mb-6 flex items-center justify-between gap-x-6">
        {start ?? <span />}
        <div className="flex items-center gap-x-6">
          <a
            href={cancelHref}
            className="text-text text-sm/6 font-semibold transition-colors hover:opacity-80"
            {...adminLinkProps(cancelHref)}
          >
            {t('common.cancel')}
          </a>
          <PendingButton form={form}>{submitLabel}</PendingButton>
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
          {...adminLinkProps(href)}
        >
          {label}
        </a>
      </div>
    );
  };
}
