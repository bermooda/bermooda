// app/ui/admin/channels-page.jsx
// /admin/channels, /admin/channels/new and /admin/channels/:id (ports of
// app/routes/admin/channels/index.jsx and
// app/components/admin/channel-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { Card, CardHeader } from '#/ui/admin/card.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Select } from '#/ui/public/form.jsx';
import { QueueListIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @typedef {{
 *   id: string,
 *   name: string,
 *   handle: string,
 *   domain?: string | null,
 *   currency: string,
 *   locale?: string,
 *   active?: boolean,
 *   isDefault?: boolean,
 * }} Channel
 */

/**
 * @param {import('remix/component').Handle<{
 *   channels: Channel[],
 *   total: number,
 *   products: Array<{ variants: Array<{ id: string, sku?: string | null }> }>,
 * }>} handle
 */
export function AdminChannelsPage(handle) {
  return () => {
    const t = getT(handle);
    const { channels, total, products } = handle.props;
    const nonDefaultChannels = channels.filter((c) => !c.isDefault);

    return (
      <div>
        <PageHeader
          title={t('admin.channels.index.title')}
          subtitle={t('admin.channels.index.subtitle')}
          actions={
            <NewLink
              href="/admin/channels/new"
              label={t('admin.channels.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.channels.index.resultsOne', { count: total })
                : t('admin.channels.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {channels.length === 0 ? (
          <EmptyState
            icon={QueueListIcon}
            title={t('admin.channels.index.emptyTitle')}
            description={t('admin.channels.index.emptyDescription')}
            action={
              <NewLink
                variant="empty"
                href="/admin/channels/new"
                label={t('admin.channels.index.newButton')}
              />
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.channels.index.col.name')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.channels.index.col.domain')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.channels.index.col.currency')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.channels.index.col.default')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.channels.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {channels.map((channel) => {
                const href = `/admin/channels/${channel.id}`;
                return (
                  <Tr
                    key={channel.id}
                    role="link"
                    tabIndex={0}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {channel.name}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {channel.handle}
                        </span>
                      </span>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 whitespace-normal sm:table-cell"
                    >
                      {channel.domain ?? (
                        <span className="text-text-muted text-xs">—</span>
                      )}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 font-mono tabular-nums md:table-cell"
                    >
                      {channel.currency}
                    </Td>
                    <Td sticky className="px-3 py-4">
                      {channel.isDefault ? (
                        <Badge tone="success">
                          {t('admin.channels.index.yes')}
                        </Badge>
                      ) : (
                        <form method="post">
                          <input
                            type="hidden"
                            name="intent"
                            value="set-default"
                          />
                          <input
                            type="hidden"
                            name="channelId"
                            value={channel.id}
                          />
                          <button
                            type="submit"
                            className="text-accent hover:text-accent-hover text-sm font-medium"
                          >
                            {t('admin.channels.index.setDefault')}
                          </button>
                        </form>
                      )}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.channels.index.edit')}
                        <span className="sr-only">, {channel.name}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}

        {nonDefaultChannels.length > 0 && products.length > 0 ? (
          <Card className="mt-8">
            <CardHeader
              title={t('admin.channels.index.priceOverride')}
              description={t('admin.channels.index.priceOverrideDescription')}
            />
            <form method="post" className="flex flex-wrap items-end gap-3">
              <input type="hidden" name="intent" value="set-price" />
              <Field
                label={t('admin.channels.index.field.channel')}
                htmlFor="override-channel"
              >
                <Select id="override-channel" name="channelId" className="w-48">
                  {nonDefaultChannels.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label={t('admin.channels.index.field.variant')}
                htmlFor="override-variant"
              >
                <Select id="override-variant" name="variantId" className="w-48">
                  {products.flatMap((p) =>
                    p.variants.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.sku ?? v.id}
                      </option>
                    ))
                  )}
                </Select>
              </Field>
              <Field
                label={t('admin.channels.index.pricePlaceholder')}
                htmlFor="override-price"
              >
                <Input
                  id="override-price"
                  name="priceCents"
                  type="number"
                  min="1"
                  className="w-32"
                />
              </Field>
              <Field
                label={t('admin.channels.index.field.currency')}
                htmlFor="override-currency"
              >
                <Input
                  id="override-currency"
                  name="currency"
                  defaultValue="USD"
                  className="w-20"
                />
              </Field>
              <Button type="submit" variant="primary">
                {t('admin.channels.index.setOverride')}
              </Button>
            </form>
          </Card>
        ) : null}
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   mode: 'create' | 'edit',
 *   channel?: Partial<Channel>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminChannelEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const { mode, channel = {}, actionData } = handle.props;
    const isCreate = mode === 'create';
    /** @param {string} key */
    const label = (key) =>
      isCreate
        ? t(`admin.channels.new.${key}`)
        : t(`admin.channels.edit.${key}`);

    const displayTitle = isCreate
      ? t('admin.channels.new.title')
      : channel.name || t('admin.channels.new.title');

    const subtitle = isCreate ? (
      t('admin.channels.new.subtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        {channel.isDefault ? (
          <Badge tone="success">{t('admin.channels.edit.defaultBadge')}</Badge>
        ) : null}
        <span>{t('admin.channels.edit.subtitle')}</span>
      </span>
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: label('breadcrumb'), href: '/admin/channels' },
                { label: displayTitle },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="channel-editor-form">
          <div className="space-y-12">
            <FormSection
              title={label('cardTitle')}
              description={label('cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={label('name')}
                  htmlFor="channel-name"
                >
                  <Input
                    id="channel-name"
                    name="name"
                    required
                    defaultValue={channel.name ?? ''}
                    placeholder={
                      isCreate
                        ? t('admin.channels.new.namePlaceholder')
                        : undefined
                    }
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={label('handle')}
                  htmlFor="channel-handle"
                >
                  <Input
                    id="channel-handle"
                    name="handle"
                    required
                    defaultValue={channel.handle ?? ''}
                    placeholder={
                      isCreate
                        ? t('admin.channels.new.handlePlaceholder')
                        : undefined
                    }
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={label('domain')}
                  htmlFor="channel-domain"
                >
                  <Input
                    id="channel-domain"
                    name="domain"
                    defaultValue={channel.domain ?? ''}
                    placeholder={label('domainPlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={label('currency')}
                  htmlFor="channel-currency"
                >
                  <Input
                    id="channel-currency"
                    name="currency"
                    defaultValue={channel.currency ?? 'USD'}
                    maxLength={3}
                    className="uppercase"
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={label('locale')}
                  htmlFor="channel-locale"
                >
                  <Input
                    id="channel-locale"
                    name="locale"
                    defaultValue={channel.locale ?? 'en'}
                  />
                </Field>
                {!isCreate ? (
                  <div className="col-span-full">
                    <label className="text-text flex cursor-pointer items-center gap-3 text-sm/6">
                      <input
                        type="checkbox"
                        name="active"
                        defaultChecked={Boolean(channel.active)}
                        className="border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded"
                      />
                      {t('admin.channels.edit.active')}
                    </label>
                  </div>
                ) : null}
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/channels"
          form="channel-editor-form"
          submitLabel={
            isCreate
              ? t('admin.channels.new.createButton')
              : t('admin.channels.edit.saveButton')
          }
        />
      </div>
    );
  };
}
