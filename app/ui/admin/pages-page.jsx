// app/ui/admin/pages-page.jsx
// /admin/pages, /admin/pages/new and /admin/pages/:id (ports of
// app/routes/admin/pages/index.jsx and app/components/admin/page-editor.jsx,
// same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { FilterPills } from '#/ui/admin/filter-pills.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { ConfirmButton } from '#/ui/admin/public/confirm-button.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import {
  localePanelProps,
  LocaleTabs,
} from '#/ui/admin/public/locale-tabs.jsx';
import { SlugField } from '#/ui/admin/public/slug-field.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { SeoFields } from '#/ui/admin/seo-fields.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';
import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';
import { DocumentTextIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {string | Date} iso
 */
function formatDate(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/**
 * @param {{ title?: string | null, slug?: string | null, id: string }} row
 */
function pageLabel(row) {
  return row.title || row.slug || `${row.id.slice(0, 8)}…`;
}

/**
 * @param {import('remix/component').Handle<{
 *   pages: Array<{
 *     id: string,
 *     title?: string | null,
 *     slug?: string | null,
 *     status: string,
 *     updatedAt: string | Date,
 *   }>,
 *   total: number,
 *   publishedCount: number,
 *   draftCount: number,
 *   page: number,
 *   totalPages: number,
 *   status: string,
 *   q: string,
 *   statusFilters: Array<{ value: string, href: string }>,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminPagesPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      pages,
      total,
      publishedCount,
      draftCount,
      page,
      totalPages,
      status,
      q,
      statusFilters,
      search,
    } = handle.props;
    const hasFilter = Boolean(q) || status !== 'all';

    return (
      <div>
        <PageHeader
          title={t('admin.pages.index.title')}
          subtitle={t('admin.pages.index.subtitle')}
          actions={
            <NewLink
              href="/admin/pages/new"
              label={t('admin.pages.index.newButton')}
            />
          }
        />

        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <Stat label={t('admin.pages.index.stat.total')} value={total} />
          <Stat
            label={t('admin.pages.index.stat.published')}
            value={publishedCount}
          />
          <Stat label={t('admin.pages.index.stat.drafts')} value={draftCount} />
        </div>

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.pages.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
            hiddenFields={status !== 'all' ? { status } : {}}
          />
          <ToolbarGroup>
            <FilterPills
              options={statusFilters.map((filter) => ({
                ...filter,
                label: t(`admin.pages.status.${filter.value}`),
              }))}
              value={status}
              ariaLabel={t('admin.pages.index.col.status')}
            />
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.pages.index.resultsOne', { count: total })
                : t('admin.pages.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {pages.length === 0 ? (
          <EmptyState
            icon={DocumentTextIcon}
            title={t('admin.pages.index.emptyTitle')}
            description={
              hasFilter
                ? t('admin.pages.index.emptyDescriptionSearch')
                : t('admin.pages.index.emptyDescription')
            }
            action={
              hasFilter ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/pages/new"
                  label={t('admin.pages.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.pages.index.col.page')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.pages.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.pages.index.col.updated')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.pages.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {pages.map((row) => {
                const label = pageLabel(row);
                const href = `/admin/pages/${row.id}`;
                return (
                  <Tr
                    key={row.id}
                    data-href={href}
                    className="group cursor-pointer"
                  >
                    <Td
                      sticky
                      className="text-text py-4 pr-3 pl-1 font-medium whitespace-normal sm:pl-0"
                    >
                      <span className="block min-w-0">
                        <span className="group-hover:text-accent block truncate font-medium transition-colors">
                          {label}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          {row.slug ?? row.id.slice(0, 8)}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge
                        tone={
                          row.status === 'published' ? 'success' : 'neutral'
                        }
                      >
                        {row.status === 'published'
                          ? t('admin.pages.status.published')
                          : t('admin.pages.status.draft')}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatDate(row.updatedAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.pages.index.edit')}
                        <span className="sr-only">, {label}</span>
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
 *   mode: 'create' | 'edit',
 *   page: { status: string, id?: string, updatedAt?: string | Date },
 *   locales: string[],
 *   translationMap: Record<string, Record<string, string>>,
 *   slugMap: Record<string, string>,
 *   activeLocale?: string,
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle `activeLocale`: the locale shown (default: the first)
 */
export function AdminPageEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const { mode, page, locales, translationMap, slugMap, actionData } =
      handle.props;
    const primaryLocale = locales[0] ?? 'en';
    const activeLocale = handle.props.activeLocale ?? primaryLocale;
    const isCreate = mode === 'create';
    const isPublished = page.status === 'published';

    const displayTitle = isCreate
      ? t('admin.pages.index.newButton')
      : translationMap[primaryLocale]?.title ||
        slugMap[primaryLocale] ||
        t('admin.pages.editor.fallbackTitle', {
          id: (page.id ?? '').slice(0, 8),
        });

    const updatedDate = page.updatedAt
      ? new Date(page.updatedAt).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

    const subtitle = isCreate ? (
      t('admin.pages.editor.createSubtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={isPublished ? 'success' : 'neutral'}>
          {isPublished
            ? t('admin.pages.status.published')
            : t('admin.pages.status.draft')}
        </Badge>
        {updatedDate ? (
          <span>{t('admin.pages.editor.updated', { date: updatedDate })}</span>
        ) : null}
      </span>
    );

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                { label: t('admin.pages.index.title'), href: '/admin/pages' },
                { label: displayTitle },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
        />

        <SuccessAlert
          message={actionData?.ok ? t('admin.pages.editor.saved') : null}
        />
        <ErrorAlert message={actionData?.error} />

        <form method="post" id="page-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.pages.editor.contentTitle')}
              description={t('admin.pages.editor.contentDescription')}
              last
            >
              {!isCreate ? (
                <div className="mb-8 max-w-2xl">
                  <Field
                    className="sm:max-w-xs"
                    label={t('admin.pages.editor.statusLabel')}
                    htmlFor="page-status"
                  >
                    <Select
                      id="page-status"
                      name="status"
                      defaultValue={page.status}
                    >
                      <option value="draft">
                        {t('admin.pages.status.draft')}
                      </option>
                      <option value="published">
                        {t('admin.pages.status.published')}
                      </option>
                    </Select>
                  </Field>
                </div>
              ) : null}

              {isCreate ? (
                <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                  <Field
                    className="sm:col-span-4"
                    label={t('admin.pages.editor.titleLabel')}
                    htmlFor="page-title"
                  >
                    <Input id="page-title" name="title" type="text" required />
                  </Field>
                  <div className="sm:col-span-4">
                    <SlugField
                      id="page-slug"
                      name="slug"
                      label={t('admin.pages.editor.slugLabel')}
                      required
                    />
                  </div>
                </div>
              ) : (
                <>
                  <LocaleTabs
                    locales={locales}
                    active={activeLocale}
                    label={t('admin.chrome.contentLanguage')}
                    exclusive
                  />
                  {locales.map((locale) => {
                    // One locale is posted at a time: the others' fields
                    // (same names) are disabled while hidden.
                    const inactive = locale !== activeLocale;
                    const fields = translationMap[locale] ?? {};
                    return (
                      <div
                        key={locale}
                        {...localePanelProps(locale)}
                        className={cx(
                          'grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 pt-6 sm:grid-cols-6',
                          inactive && 'hidden'
                        )}
                      >
                        <input
                          type="hidden"
                          name="locale"
                          value={locale}
                          disabled={inactive}
                        />
                        <Field
                          className="sm:col-span-4"
                          label={t('admin.pages.editor.titleLabel')}
                          htmlFor={`title-${locale}`}
                        >
                          <Input
                            id={`title-${locale}`}
                            name="title"
                            type="text"
                            defaultValue={fields.title ?? ''}
                            disabled={inactive}
                          />
                        </Field>
                        <div className="sm:col-span-4">
                          <SlugField
                            id={`slug-${locale}`}
                            name="slug"
                            label={t('admin.pages.editor.slugLabelLocale', {
                              locale,
                            })}
                            defaultValue={slugMap[locale] ?? ''}
                            disabled={inactive}
                          />
                        </div>
                        <Field
                          className="col-span-full"
                          label={t('admin.pages.editor.bodyLabel')}
                          htmlFor={`body-${locale}`}
                        >
                          <Textarea
                            id={`body-${locale}`}
                            name="body"
                            rows={10}
                            defaultValue={fields.body ?? ''}
                            disabled={inactive}
                          />
                        </Field>
                        <div className="col-span-full">
                          <SeoFields
                            titleFieldName="metaTitle"
                            descriptionFieldName="metaDescription"
                            titleId={`meta-title-${locale}`}
                            descriptionId={`meta-desc-${locale}`}
                            titleLabel={t('admin.pages.editor.metaTitle')}
                            descriptionLabel={t(
                              'admin.pages.editor.metaDescription'
                            )}
                            defaultTitle={fields.metaTitle ?? ''}
                            defaultDescription={fields.metaDescription ?? ''}
                            disabled={inactive}
                          />
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </FormSection>
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/pages"
          form="page-editor-form"
          submitLabel={
            isCreate
              ? t('admin.pages.editor.create')
              : t('admin.pages.editor.save')
          }
          start={
            isCreate ? null : (
              <form method="post">
                <input type="hidden" name="intent" value="delete" />
                <ConfirmButton
                  message={t('admin.pages.editor.confirmDelete')}
                  className="text-danger hover:text-danger/80 text-sm/6 font-semibold transition-colors"
                >
                  {t('admin.pages.editor.delete')}
                </ConfirmButton>
              </form>
            )
          }
        />
      </div>
    );
  };
}
