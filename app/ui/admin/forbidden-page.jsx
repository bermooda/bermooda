// app/ui/admin/forbidden-page.jsx
// The 403 page of the admin: a page or action the signed-in user's role does
// not cover. The shell around it keeps the pages they may open at hand.

import { getAccess } from '#/ui/admin/access.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { getT } from '#/ui/app-context.jsx';
import { buttonClassName } from '#/ui/public/button.jsx';

/** @param {import('remix/component').Handle<{}>} handle */
export function AdminForbiddenPage(handle) {
  return () => {
    const t = getT(handle);
    return (
      <div>
        <PageHeader
          title={t('admin.forbidden.title')}
          subtitle={t('admin.forbidden.description')}
        />
        {getAccess(handle).canOpen('/admin/dashboard') ? (
          <div className="flex">
            <a href="/admin/dashboard" className={buttonClassName('secondary')}>
              {t('admin.forbidden.backToDashboard')}
            </a>
          </div>
        ) : null}
      </div>
    );
  };
}
