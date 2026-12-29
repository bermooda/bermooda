// app/ui/admin/customer-groups-page.jsx
// /admin/customer-groups, /admin/customer-groups/new and
// /admin/customer-groups/:id (ports of
// app/routes/admin/customer-groups/{index,$id}.jsx and
// app/components/admin/customer-group-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { BackLink, EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { CustomerPicker } from '#/ui/admin/public/customer-picker.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { UserGroupIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   groups: Array<{
 *     id: string,
 *     name: string,
 *     handle: string,
 *     _count: { members: number, priceLists: number },
 *   }>,
 *   total: number,
 *   q: string,
 * }>} handle
 */
export function AdminCustomerGroupsPage(handle) {
  return () => {
    const t = getT(handle);
    const { groups, total, q } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.customerGroups.index.title')}
          subtitle={t('admin.customerGroups.index.subtitle')}
          actions={
            <NewLink
              href="/admin/customer-groups/new"
              label={t('admin.customerGroups.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.customerGroups.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.customerGroups.index.resultsOne', { count: total })
                : t('admin.customerGroups.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {groups.length === 0 ? (
          <EmptyState
            icon={UserGroupIcon}
            title={
              q
                ? t('admin.customerGroups.index.emptyTitleSearch')
                : t('admin.customerGroups.index.emptyTitle')
            }
            description={
              q
                ? t('admin.customerGroups.index.emptyDescriptionSearch')
                : t('admin.customerGroups.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/customer-groups/new"
                  label={t('admin.customerGroups.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.customerGroups.index.col.group')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.customerGroups.index.col.members')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.customerGroups.index.col.priceLists')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.customerGroups.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {groups.map((group) => {
                const href = `/admin/customer-groups/${group.id}`;
                return (
                  <Tr
                    key={group.id}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {group.name}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {group.handle}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4 tabular-nums">
                      {group._count.members}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums sm:table-cell"
                    >
                      {group._count.priceLists}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.customerGroups.index.edit')}
                        <span className="sr-only">, {group.name}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewCustomerGroupPage(handle) {
  return () => {
    const t = getT(handle);
    const { actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.customerGroups.new.breadcrumb'),
                  href: '/admin/customer-groups',
                },
                { label: t('admin.customerGroups.new.title') },
              ]}
            />
          }
          title={t('admin.customerGroups.new.title')}
          subtitle={t('admin.customerGroups.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="customer-group-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.customerGroups.new.cardTitle')}
              description={t('admin.customerGroups.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.customerGroups.new.name')}
                  htmlFor="group-name"
                >
                  <Input
                    id="group-name"
                    name="name"
                    required
                    placeholder={t('admin.customerGroups.new.namePlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.customerGroups.new.handle')}
                  htmlFor="group-handle"
                >
                  <Input
                    id="group-handle"
                    name="handle"
                    required
                    placeholder={t(
                      'admin.customerGroups.new.handlePlaceholder'
                    )}
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/customer-groups"
          form="customer-group-editor-form"
          submitLabel={t('admin.customerGroups.new.createButton')}
        />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   group: {
 *     id: string,
 *     name: string,
 *     handle: string,
 *     _count: { members: number, priceLists: number },
 *     members: Array<{
 *       id: string,
 *       customerId: string,
 *       customer: { email: string },
 *     }>,
 *   },
 *   actionData?: { ok?: boolean, intent?: string, error?: string },
 * }>} handle
 */
export function AdminCustomerGroupPage(handle) {
  return () => {
    const t = getT(handle);
    const { group, actionData } = handle.props;

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.customerGroups.detail.breadcrumb'),
                  href: '/admin/customer-groups',
                },
                { label: group.name },
              ]}
            />
          }
          title={group.name}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone="accent" className="font-mono">
                {group.handle}
              </Badge>
              <span>
                {t('admin.customerGroups.detail.subtitle', {
                  handle: group.handle,
                  members: group._count.members,
                  priceLists: group._count.priceLists,
                })}
              </span>
            </span>
          }
        />

        <ErrorAlert message={actionData?.error} />
        <SuccessAlert
          message={
            actionData?.ok
              ? t(
                  actionData.intent === 'remove-member'
                    ? 'admin.customerGroups.detail.memberRemoved'
                    : 'admin.customerGroups.detail.memberAdded'
                )
              : null
          }
        />

        <div className="space-y-12">
          <FormSection
            title={t('admin.customerGroups.detail.membersTitle')}
            description={t('admin.customerGroups.detail.membersDescription')}
            last
          >
            {group.members.length === 0 ? (
              <p className="text-text-muted mb-6 text-sm">
                {t('admin.customerGroups.detail.noMembers')}
              </p>
            ) : (
              <ul className="divide-border border-border mb-6 divide-y rounded-lg border text-sm">
                {group.members.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="text-text min-w-0 wrap-anywhere">
                      {row.customer.email}
                    </span>
                    <form method="post">
                      <input
                        type="hidden"
                        name="intent"
                        value="remove-member"
                      />
                      <input
                        type="hidden"
                        name="customerId"
                        value={row.customerId}
                      />
                      <Button type="submit" variant="secondary">
                        {t('admin.customerGroups.detail.remove')}
                      </Button>
                    </form>
                  </li>
                ))}
              </ul>
            )}

            <form
              method="post"
              className="flex max-w-2xl flex-wrap items-end gap-3"
            >
              <input type="hidden" name="intent" value="add-member" />
              <CustomerPicker
                id="group-customer"
                name="customerId"
                label={t('admin.customerGroups.detail.customer')}
                searchHref="/admin/customers/search"
                excludeIds={group.members.map((m) => m.customerId)}
                placeholder={t('admin.customerGroups.detail.selectCustomer')}
                emptyMessage={t(
                  'admin.customerGroups.detail.noCustomersAvailable'
                )}
                loadingMessage={t('admin.customerGroups.detail.searching')}
                submitLabel={t('admin.customerGroups.detail.addMember')}
              />
            </form>
          </FormSection>
        </div>

        <BackLink
          href="/admin/customer-groups"
          label={t('admin.customerGroups.detail.backToGroups')}
        />
      </div>
    );
  };
}
