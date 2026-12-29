// app/ui/admin/companies-page.jsx
// /admin/companies, /admin/companies/new and /admin/companies/:id (ports of
// app/routes/admin/companies/{index,$id}.jsx and
// app/components/admin/company-editor.jsx, same markup and classes).

import { getAccess } from '#/ui/admin/access.js';
import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { BackLink, EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { CustomerPicker } from '#/ui/admin/public/customer-picker.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { BuildingOffice2Icon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {import('remix/component').Handle<{
 *   companies: Array<{
 *     id: string,
 *     name: string,
 *     taxId?: string | null,
 *     netTermsDays: number,
 *     memberCount?: number,
 *     quoteCount?: number,
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminCompaniesPage(handle) {
  return () => {
    const t = getT(handle);
    const { canOpen } = getAccess(handle);
    const { companies, total, page, totalPages, q, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.companies.index.title')}
          subtitle={t('admin.companies.index.subtitle')}
          actions={
            <div className="flex items-center gap-3">
              {canOpen('/admin/quotes') ? (
                <a
                  href="/admin/quotes"
                  className="text-text-muted hover:text-text text-sm font-medium"
                >
                  {t('admin.companies.index.viewQuotes')}
                </a>
              ) : null}
              <NewLink
                href="/admin/companies/new"
                label={t('admin.companies.index.newButton')}
              />
            </div>
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.companies.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.companies.index.resultsOne', { count: total })
                : t('admin.companies.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {companies.length === 0 ? (
          <EmptyState
            icon={BuildingOffice2Icon}
            title={
              q
                ? t('admin.companies.index.emptyTitleSearch')
                : t('admin.companies.index.emptyTitle')
            }
            description={
              q
                ? t('admin.companies.index.emptyDescriptionSearch')
                : t('admin.companies.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/companies/new"
                  label={t('admin.companies.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.companies.index.col.company')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.companies.index.col.netTerms')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.companies.index.col.members')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.companies.index.col.quotes')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.companies.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {companies.map((company) => {
                const href = `/admin/companies/${company.id}`;
                return (
                  <Tr
                    key={company.id}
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
                          {company.name}
                        </span>
                        {company.taxId ? (
                          <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                            {company.taxId}
                          </span>
                        ) : null}
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4 tabular-nums">
                      {t('admin.companies.index.netTermsDays', {
                        days: company.netTermsDays,
                      })}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums sm:table-cell"
                    >
                      {company.memberCount ?? 0}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {company.quoteCount ?? 0}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.companies.index.edit')}
                        <span className="sr-only">, {company.name}</span>
                      </a>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        )}

        <Pagination page={page} totalPages={totalPages} search={search} />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminNewCompanyPage(handle) {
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
                  label: t('admin.companies.new.breadcrumb'),
                  href: '/admin/companies',
                },
                { label: t('admin.companies.new.title') },
              ]}
            />
          }
          title={t('admin.companies.new.title')}
          subtitle={t('admin.companies.new.subtitle')}
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="company-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.companies.new.cardTitle')}
              description={t('admin.companies.new.cardDescription')}
              last
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-3"
                  label={t('admin.companies.new.name')}
                  htmlFor="company-name"
                >
                  <Input
                    id="company-name"
                    name="name"
                    required
                    placeholder={t('admin.companies.new.namePlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.companies.new.taxId')}
                  htmlFor="company-tax-id"
                >
                  <Input
                    id="company-tax-id"
                    name="taxId"
                    placeholder={t('admin.companies.new.taxIdPlaceholder')}
                  />
                </Field>
                <Field
                  className="sm:col-span-3"
                  label={t('admin.companies.new.netTerms')}
                  htmlFor="company-net-terms"
                >
                  <Input
                    id="company-net-terms"
                    name="netTermsDays"
                    type="number"
                    min="0"
                    defaultValue="30"
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/companies"
          form="company-editor-form"
          submitLabel={t('admin.companies.new.createButton')}
        />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   company: {
 *     id: string,
 *     name: string,
 *     active: boolean,
 *     taxId?: string | null,
 *     netTermsDays: number,
 *     memberCount?: number,
 *     quoteCount?: number,
 *     members?: Array<{
 *       id: string,
 *       role: string,
 *       customer?: { id: string, email: string } | null,
 *     }>,
 *   },
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle
 */
export function AdminCompanyPage(handle) {
  return () => {
    const t = getT(handle);
    const { company, actionData } = handle.props;
    const members = company.members ?? [];

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.companies.detail.breadcrumb'),
                  href: '/admin/companies',
                },
                { label: company.name },
              ]}
            />
          }
          title={company.name}
          subtitle={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Badge tone={company.active ? 'success' : 'neutral'}>
                {company.active
                  ? t('admin.companies.detail.active')
                  : t('admin.companies.detail.inactive')}
              </Badge>
              <span>
                {t('admin.companies.detail.subtitle', {
                  days: company.netTermsDays,
                  members: company.memberCount ?? 0,
                  quotes: company.quoteCount ?? 0,
                })}
              </span>
            </span>
          }
        />

        <ErrorAlert message={actionData?.error} />
        <SuccessAlert
          message={
            actionData?.ok ? t('admin.companies.detail.memberAdded') : null
          }
        />

        <div className="space-y-12">
          <FormSection
            title={t('admin.companies.detail.detailsTitle')}
            description={
              company.taxId
                ? t('admin.companies.detail.taxIdSet', { taxId: company.taxId })
                : t('admin.companies.detail.noTaxId')
            }
          >
            <dl className="grid max-w-2xl gap-6 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-text-muted">
                  {t('admin.companies.detail.status')}
                </dt>
                <dd className="text-text mt-1 font-medium">
                  {company.active
                    ? t('admin.companies.detail.active')
                    : t('admin.companies.detail.inactive')}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">
                  {t('admin.companies.detail.netTerms')}
                </dt>
                <dd className="text-text mt-1 font-medium tabular-nums">
                  {t('admin.companies.detail.netTermsValue', {
                    days: company.netTermsDays,
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">
                  {t('admin.companies.detail.taxId')}
                </dt>
                <dd className="text-text mt-1 font-medium">
                  {company.taxId || '—'}
                </dd>
              </div>
            </dl>
          </FormSection>

          <FormSection
            title={t('admin.companies.detail.membersTitle')}
            description={t('admin.companies.detail.membersDescription')}
            last
          >
            {members.length === 0 ? (
              <p className="text-text-muted mb-6 text-sm">
                {t('admin.companies.detail.noMembers')}
              </p>
            ) : (
              <ul className="divide-border border-border mb-6 divide-y rounded-lg border text-sm">
                {members.map((member) => (
                  <li
                    key={member.id}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <span className="text-text">
                      {member.customer?.email ?? member.id}
                    </span>
                    <span className="text-text-muted text-xs font-medium tracking-wide uppercase">
                      {member.role}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <form
              method="post"
              className="flex max-w-2xl flex-wrap items-end gap-3"
            >
              <input type="hidden" name="intent" value="add-member" />
              <input type="hidden" name="companyId" value={company.id} />
              <CustomerPicker
                id="member-customer"
                name="customerId"
                label={t('admin.companies.detail.customer')}
                searchHref="/admin/customers/search"
                excludeIds={members
                  .map((m) => m.customer?.id)
                  .filter((id) => Boolean(id))}
                placeholder={t('admin.companies.detail.selectCustomer')}
                emptyMessage={t('admin.companies.detail.noCustomersAvailable')}
                loadingMessage={t('admin.companies.detail.searching')}
                submitLabel={t('admin.companies.detail.addMember')}
              />
            </form>
          </FormSection>
        </div>

        <BackLink
          href="/admin/companies"
          label={t('admin.companies.detail.backToCompanies')}
        />
      </div>
    );
  };
}
