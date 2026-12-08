// app/ui/admin/api-settings-page.jsx
// /admin/api-settings, /admin/api-settings/keys/new and
// /admin/api-settings/webhooks/new (ports of
// app/routes/admin/api-settings.jsx, app/components/admin/api-key-editor.jsx
// and webhook-editor.jsx, same markup and classes). The API keys and the
// webhooks are both rendered; `PanelTabs` shows one.

import { API_KEY_SCOPES } from '#/core/api-keys/scopes';

import { Breadcrumbs } from '#/ui/admin/breadcrumbs';
import { EmptyState } from '#/ui/admin/empty-state';
import { formatShortDate } from '#/ui/admin/format';
import { PageHeader } from '#/ui/admin/page-header';
import { NewLink } from '#/ui/admin/primary-link';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert';
import { Badge } from '#/ui/admin/public/badge';
import { ConfirmButton } from '#/ui/admin/public/confirm-button';
import { CopyButton } from '#/ui/admin/public/copy-button';
import { FormSection } from '#/ui/admin/public/form-section';
import { PanelTabs } from '#/ui/admin/public/panel-tabs';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table';
import { adminLinkProps } from '#/ui/admin/remix-paths';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar';
import { getT } from '#/ui/app-context';
import { Field, Input } from '#/ui/public/form';
import { BoltIcon, KeyIcon, TrashIcon } from '#/ui/public/icons/outline-24';
import { PendingButton } from '#/ui/public/pending-button';

/**
 * @typedef {(key: string, params?: Record<string, unknown>) => string} Translate
 * @typedef {{
 *   id: string,
 *   label: string,
 *   scopes: string[],
 *   lastUsedAt?: string | Date | null,
 *   createdAt: string | Date,
 * }} ApiKey
 * @typedef {{
 *   id: string,
 *   url: string,
 *   label?: string | null,
 *   events: string[],
 *   active: boolean,
 *   createdAt: string | Date,
 * }} WebhookSubscription
 */

const CHECKBOX_CLASS =
  'border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded';

/**
 * @param {import('remix/component').Handle<{
 *   apiKeys: ApiKey[],
 *   subscriptions: WebhookSubscription[],
 *   active: 'keys' | 'webhooks',
 * }>} handle `active`: the section shown (after a webhook action, the
 *   webhooks)
 */
export function AdminApiSettingsPage(handle) {
  return () => {
    const t = getT(handle);
    const { apiKeys, subscriptions, active } = handle.props;
    return (
      <div>
        <PageHeader
          title={t('admin.apiSettings.index.title')}
          subtitle={
            <>
              {t('admin.apiSettings.index.subtitle')}{' '}
              <code className="font-mono text-xs">/api/admin/v1</code>
            </>
          }
        />

        <PanelTabs
          tabs={[
            { name: 'keys', label: t('admin.apiSettings.index.tab.keys') },
            {
              name: 'webhooks',
              label: t('admin.apiSettings.index.tab.webhooks'),
            },
          ]}
          active={active}
          className="mb-6"
        />

        <div data-tab-panel="keys" hidden={active !== 'keys'}>
          {apiKeysSection(t, apiKeys)}
        </div>
        <div data-tab-panel="webhooks" hidden={active !== 'webhooks'}>
          {webhooksSection(t, subscriptions)}
        </div>
      </div>
    );
  };
}

/**
 * @param {Translate} t
 * @param {ApiKey[]} apiKeys
 */
function apiKeysSection(t, apiKeys) {
  const count = apiKeys.length;
  const newHref = '/admin/api-settings/keys/new';
  return (
    <div>
      <p className="text-text-muted mb-4 text-sm">
        {t('admin.apiSettings.index.keysDescription')}
      </p>

      <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
        <ToolbarGroup>
          <span className="text-text-muted text-sm">
            {count === 1
              ? t('admin.apiSettings.index.keysResultsOne', { count })
              : t('admin.apiSettings.index.keysResults', { count })}
          </span>
        </ToolbarGroup>
        <ToolbarGroup>
          <NewLink
            href={newHref}
            label={t('admin.apiSettings.index.createKey')}
          />
        </ToolbarGroup>
      </Toolbar>

      {count === 0 ? (
        <EmptyState
          icon={KeyIcon}
          title={t('admin.apiSettings.index.emptyKeysTitle')}
          description={t('admin.apiSettings.index.emptyKeysDescription')}
          action={
            <NewLink
              variant="empty"
              href={newHref}
              label={t('admin.apiSettings.index.createKey')}
            />
          }
        />
      ) : (
        <Table variant="sticky" className="mt-2">
          <THead sticky>
            <tr>
              <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                {t('admin.apiSettings.index.col.label')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                {t('admin.apiSettings.index.col.scopes')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                {t('admin.apiSettings.index.col.lastUsed')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                {t('admin.apiSettings.index.col.created')}
              </Th>
              <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                <span className="sr-only">
                  {t('admin.apiSettings.index.revokeTitle')}
                </span>
              </Th>
            </tr>
          </THead>
          <TBody sticky>
            {apiKeys.map((key) => (
              <Tr key={key.id}>
                <Td
                  sticky
                  className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                >
                  <span className="block min-w-0">
                    <span className="block truncate font-medium">
                      {key.label}
                    </span>
                    <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                      {key.id.slice(0, 8)}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-1 sm:hidden">
                      {key.scopes.map((scope) => (
                        <Badge key={scope} tone="accent">
                          {scope}
                        </Badge>
                      ))}
                    </span>
                  </span>
                </Td>
                <Td
                  sticky
                  className="hidden px-3 py-4 whitespace-normal sm:table-cell"
                >
                  <div className="flex max-w-xs flex-wrap gap-1">
                    {key.scopes.length === 0 ? (
                      <span className="text-text-muted text-xs">—</span>
                    ) : (
                      key.scopes.map((scope) => (
                        <Badge key={scope} tone="accent">
                          {scope}
                        </Badge>
                      ))
                    )}
                  </div>
                </Td>
                <Td
                  sticky
                  className="hidden px-3 py-4 tabular-nums md:table-cell"
                >
                  {key.lastUsedAt
                    ? formatShortDate(key.lastUsedAt)
                    : t('admin.apiSettings.index.never')}
                </Td>
                <Td
                  sticky
                  className="hidden px-3 py-4 tabular-nums lg:table-cell"
                >
                  {formatShortDate(key.createdAt)}
                </Td>
                <Td
                  sticky
                  className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                >
                  <form method="post" className="inline">
                    <input type="hidden" name="intent" value="revoke-api-key" />
                    <input type="hidden" name="id" value={key.id} />
                    <ConfirmButton
                      message={t('admin.apiSettings.index.revokeConfirm', {
                        label: key.label,
                      })}
                      className="text-danger hover:text-danger/80 inline-flex items-center gap-1 disabled:opacity-50"
                      title={t('admin.apiSettings.index.revokeTitle')}
                    >
                      <TrashIcon className="h-4 w-4" />
                      <span className="sr-only">
                        {t('admin.apiSettings.index.revokeTitle')}, {key.label}
                      </span>
                    </ConfirmButton>
                  </form>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}

/**
 * @param {Translate} t
 * @param {WebhookSubscription[]} subscriptions
 */
function webhooksSection(t, subscriptions) {
  const count = subscriptions.length;
  const newHref = '/admin/api-settings/webhooks/new';
  return (
    <div>
      <p className="text-text-muted mb-4 text-sm">
        {t('admin.apiSettings.index.webhooksDescription')}
      </p>

      <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
        <ToolbarGroup>
          <span className="text-text-muted text-sm">
            {count === 1
              ? t('admin.apiSettings.index.webhooksResultsOne', { count })
              : t('admin.apiSettings.index.webhooksResults', { count })}
          </span>
        </ToolbarGroup>
        <ToolbarGroup>
          <NewLink
            href={newHref}
            label={t('admin.apiSettings.index.addEndpoint')}
          />
        </ToolbarGroup>
      </Toolbar>

      {count === 0 ? (
        <EmptyState
          icon={BoltIcon}
          title={t('admin.apiSettings.index.emptyWebhooksTitle')}
          description={t('admin.apiSettings.index.emptyWebhooksDescription')}
          action={
            <NewLink
              variant="empty"
              href={newHref}
              label={t('admin.apiSettings.index.addEndpoint')}
            />
          }
        />
      ) : (
        <Table variant="sticky" className="mt-2">
          <THead sticky>
            <tr>
              <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                {t('admin.apiSettings.index.col.url')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                {t('admin.apiSettings.index.col.events')}
              </Th>
              <Th sticky className="px-3 py-3.5">
                {t('admin.apiSettings.index.col.status')}
              </Th>
              <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                {t('admin.apiSettings.index.col.created')}
              </Th>
              <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                <span className="sr-only">
                  {t('admin.apiSettings.index.deleteTitle')}
                </span>
              </Th>
            </tr>
          </THead>
          <TBody sticky>
            {subscriptions.map((sub) => (
              <Tr key={sub.id}>
                <Td
                  sticky
                  className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                >
                  <span className="block min-w-0">
                    <span className="block truncate font-medium">
                      {sub.label || sub.url}
                    </span>
                    {sub.label ? (
                      <span
                        className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal"
                        title={sub.url}
                      >
                        {sub.url}
                      </span>
                    ) : (
                      <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                        {sub.id.slice(0, 8)}
                      </span>
                    )}
                    <span className="mt-1 flex flex-wrap gap-1 lg:hidden">
                      {sub.events.map((event) => (
                        <Badge key={event} className="font-mono">
                          {event}
                        </Badge>
                      ))}
                    </span>
                  </span>
                </Td>
                <Td
                  sticky
                  className="hidden px-3 py-4 whitespace-normal lg:table-cell"
                >
                  <div className="flex max-w-xs flex-wrap gap-1">
                    {sub.events.length === 0 ? (
                      <span className="text-text-muted text-xs">—</span>
                    ) : (
                      sub.events.map((event) => (
                        <Badge key={event} className="font-mono">
                          {event}
                        </Badge>
                      ))
                    )}
                  </div>
                </Td>
                <Td sticky className="px-3 py-4">
                  <form method="post">
                    <input type="hidden" name="intent" value="toggle-webhook" />
                    <input type="hidden" name="id" value={sub.id} />
                    <input
                      type="hidden"
                      name="active"
                      value={String(sub.active)}
                    />
                    <button
                      type="submit"
                      className="disabled:opacity-50"
                      title={
                        sub.active
                          ? t('admin.apiSettings.index.pauseWebhook')
                          : t('admin.apiSettings.index.activateWebhook')
                      }
                    >
                      <Badge tone={sub.active ? 'success' : 'neutral'}>
                        {sub.active
                          ? t('admin.apiSettings.index.statusActive')
                          : t('admin.apiSettings.index.statusPaused')}
                      </Badge>
                    </button>
                  </form>
                </Td>
                <Td
                  sticky
                  className="hidden px-3 py-4 tabular-nums md:table-cell"
                >
                  {formatShortDate(sub.createdAt)}
                </Td>
                <Td
                  sticky
                  className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                >
                  <form method="post" className="inline">
                    <input type="hidden" name="intent" value="delete-webhook" />
                    <input type="hidden" name="id" value={sub.id} />
                    <ConfirmButton
                      message={t('admin.apiSettings.index.deleteConfirm', {
                        url: sub.url,
                      })}
                      className="text-danger hover:text-danger/80 inline-flex items-center gap-1 disabled:opacity-50"
                      title={t('admin.apiSettings.index.deleteTitle')}
                    >
                      <TrashIcon className="h-4 w-4" />
                      <span className="sr-only">
                        {t('admin.apiSettings.index.deleteTitle')}, {sub.url}
                      </span>
                    </ConfirmButton>
                  </form>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      <div className="border-border bg-surface mt-6 rounded-xl border px-4 py-3">
        <p className="text-text-muted text-xs">
          <strong className="text-text font-semibold">
            {t('admin.apiSettings.index.signatureVerification')}
          </strong>{' '}
          {t('admin.apiSettings.index.signatureHelp')}
        </p>
      </div>
    </div>
  );
}

/**
 * The bottom bar of the create pages: Cancel (or Back, once created) and
 * the submit button.
 *
 * @param {import('remix/component').Handle<{
 *   form: string,
 *   cancelLabel: string,
 *   submitLabel?: string,
 * }>} handle without `submitLabel`, no submit button
 */
function CreateActions(handle) {
  return () => {
    const { form, cancelLabel, submitLabel } = handle.props;
    return (
      <div className="mt-6 mb-6 flex items-center justify-between gap-x-6">
        <span />
        <div className="flex items-center gap-x-6">
          <a
            href="/admin/api-settings"
            className="text-text text-sm/6 font-semibold transition-colors hover:opacity-80"
            {...adminLinkProps('/admin/api-settings')}
          >
            {cancelLabel}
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
 * /admin/api-settings/keys/new: create an API key; once created, the page
 * shows the key (only this once).
 *
 * @param {import('remix/component').Handle<{
 *   actionData?: { ok?: boolean, key?: string, error?: string },
 * }>} handle
 */
export function AdminApiKeyNewPage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;
    const createdKey = actionData?.ok ? actionData.key : null;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.apiSettings.keysNew.breadcrumbApi'),
                  href: '/admin/api-settings',
                },
                { label: t('admin.apiSettings.keysNew.breadcrumb') },
              ]}
            />
          }
          title={t('admin.apiSettings.keysNew.title')}
          subtitle={t('admin.apiSettings.keysNew.subtitle')}
        />

        {createdKey ? (
          <div className="bg-success/10 border-success/30 mb-6 rounded-md border p-4">
            <SuccessAlert
              message={t('admin.apiSettings.keysNew.createdAlert')}
            />
            <div className="text-success mt-2 flex items-center font-mono text-sm">
              <code className="break-all">{createdKey}</code>
              <CopyButton
                value={createdKey}
                title={t('admin.apiSettings.keysNew.copyTitle')}
              />
            </div>
          </div>
        ) : null}

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="api-key-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.apiSettings.keysNew.cardTitle')}
              description={t('admin.apiSettings.keysNew.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.keysNew.label')}
                  htmlFor="api-key-label"
                >
                  <Input
                    id="api-key-label"
                    name="label"
                    required
                    placeholder={t(
                      'admin.apiSettings.keysNew.labelPlaceholder'
                    )}
                    disabled={Boolean(createdKey)}
                  />
                </Field>
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.keysNew.scopes')}
                >
                  {/* `mb-2`: the React field's hidden `scopes` inputs came
                      after this row, so the field's `space-y-2` put 8px
                      under it. */}
                  <div className="mb-2 flex flex-wrap gap-4">
                    {API_KEY_SCOPES.map((scope) => (
                      <label
                        key={scope}
                        className="text-text flex items-center gap-1.5 text-sm"
                      >
                        <input
                          type="checkbox"
                          name="scopes"
                          value={scope}
                          defaultChecked={scope === 'admin'}
                          disabled={Boolean(createdKey)}
                          className={CHECKBOX_CLASS}
                        />
                        <span className="capitalize">{scope}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <CreateActions
          form="api-key-editor-form"
          cancelLabel={
            createdKey
              ? t('admin.apiSettings.keysNew.back')
              : t('common.cancel')
          }
          submitLabel={
            createdKey ? undefined : t('admin.apiSettings.keysNew.createButton')
          }
        />
      </div>
    );
  };
}

/**
 * /admin/api-settings/webhooks/new: add a webhook endpoint.
 *
 * @param {import('remix/component').Handle<{
 *   supportedEvents: readonly string[],
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminWebhookNewPage(handle) {
  return () => {
    const t = getT(handle);
    const { supportedEvents, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.apiSettings.webhooksNew.breadcrumbApi'),
                  href: '/admin/api-settings',
                },
                { label: t('admin.apiSettings.webhooksNew.breadcrumb') },
              ]}
            />
          }
          title={t('admin.apiSettings.webhooksNew.title')}
          subtitle={t('admin.apiSettings.webhooksNew.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="webhook-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.apiSettings.webhooksNew.cardTitle')}
              description={t('admin.apiSettings.webhooksNew.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.webhooksNew.url')}
                  htmlFor="webhook-url"
                >
                  <Input
                    id="webhook-url"
                    name="url"
                    type="url"
                    required
                    placeholder={t(
                      'admin.apiSettings.webhooksNew.urlPlaceholder'
                    )}
                  />
                </Field>
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.webhooksNew.secret')}
                  htmlFor="webhook-secret"
                  hint={t('admin.apiSettings.webhooksNew.secretHelp')}
                >
                  <Input
                    id="webhook-secret"
                    name="secret"
                    required
                    placeholder={t(
                      'admin.apiSettings.webhooksNew.secretPlaceholder'
                    )}
                  />
                </Field>
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.webhooksNew.label')}
                  htmlFor="webhook-label"
                >
                  <Input
                    id="webhook-label"
                    name="label"
                    placeholder={t(
                      'admin.apiSettings.webhooksNew.labelPlaceholder'
                    )}
                  />
                </Field>
                <Field
                  className="col-span-full"
                  label={t('admin.apiSettings.webhooksNew.events')}
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    {supportedEvents.map((event) => (
                      <label
                        key={event}
                        className="text-text flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          name="events"
                          value={event}
                          className={CHECKBOX_CLASS}
                        />
                        <code className="text-xs">{event}</code>
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <CreateActions
          form="webhook-editor-form"
          cancelLabel={t('common.cancel')}
          submitLabel={t('admin.apiSettings.webhooksNew.createButton')}
        />
      </div>
    );
  };
}
