// app/ui/admin/security-page.jsx
// /admin/security: turn email two-factor sign-in on or off (port of
// app/routes/admin/security.jsx, same markup and classes). The form posts to
// the page; the handler calls Better Auth and re-renders with the result.

import { PageHeader } from '#/ui/admin/page-header';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert';
import { FormSection } from '#/ui/admin/public/form-section';
import { adminLinkProps } from '#/ui/admin/remix-paths';
import { getT } from '#/ui/app-context';
import { Field, Input } from '#/ui/public/form';
import { PendingButton } from '#/ui/public/pending-button';

/**
 * @param {import('remix/component').Handle<{
 *   twoFactorEnabled: boolean,
 *   emailReady: boolean,
 *   actionData?: { error?: string, success?: string, backupCodes?: string[] },
 * }>} handle
 */
export function AdminSecurityPage(handle) {
  return () => {
    const t = getT(handle);
    const { twoFactorEnabled, emailReady, actionData } = handle.props;
    const backupCodes = actionData?.backupCodes;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          title={t('admin.security.title')}
          subtitle={t('admin.security.subtitle')}
        />

        <SuccessAlert message={actionData?.success} />
        <ErrorAlert message={actionData?.error} />

        {!emailReady ? (
          <div className="bg-warn/10 border-warn/30 mb-4 rounded-md border p-4">
            <p className="text-text text-sm/6">
              {t('admin.security.emailNotReadyHelp')}{' '}
              <a
                href="/admin/plugins"
                className="text-accent font-semibold hover:underline"
                {...adminLinkProps('/admin/plugins')}
              >
                {t('admin.security.pluginsLink')}
              </a>
              .
            </p>
          </div>
        ) : null}

        <form method="post" className="space-y-12">
          <FormSection
            title={t('admin.security.twoFactorTitle')}
            description={t('admin.security.twoFactorDescription')}
            last
          >
            <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
              <div className="sm:col-span-6">
                <p className="text-text text-sm">
                  {twoFactorEnabled
                    ? t('admin.security.statusEnabled')
                    : t('admin.security.statusDisabled')}
                </p>
              </div>
              <Field
                className="sm:col-span-4"
                label={t('admin.security.password')}
                htmlFor="security-password"
              >
                <Input
                  id="security-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                />
              </Field>
              <div className="flex flex-wrap items-end gap-3 sm:col-span-6">
                {twoFactorEnabled ? (
                  <PendingButton name="intent" value="disable" variant="danger">
                    {t('admin.security.disableButton')}
                  </PendingButton>
                ) : (
                  <PendingButton
                    name="intent"
                    value="enable"
                    variant="secondary"
                    disabled={!emailReady}
                  >
                    {t('admin.security.enableButton')}
                  </PendingButton>
                )}
              </div>
            </div>
          </FormSection>
        </form>

        {backupCodes ? (
          <div className="bg-surface border-border mt-8 rounded-md border p-4">
            <h3 className="text-text text-sm font-semibold">
              {t('admin.security.backupCodesTitle')}
            </h3>
            <p className="text-text-muted mt-1 text-sm">
              {t('admin.security.backupCodesHelp')}
            </p>
            <ul className="text-text mt-3 list-inside list-disc font-mono text-sm">
              {backupCodes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    );
  };
}
