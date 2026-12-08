// app/ui/admin/collections-page.jsx
// /admin/collections, /admin/collections/new and /admin/collections/:id
// (ports of app/routes/admin/collections/index.jsx and
// app/components/admin/collection-editor.jsx, same markup and classes).

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import {
  CollectionItemsSection,
  CollectionTypeBadge,
} from '#/ui/admin/public/collection-type.jsx';
import { ConfirmButton } from '#/ui/admin/public/confirm-button.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';
import { RectangleStackIcon } from '#/ui/public/icons/outline-24.js';

/**
 * @param {string} type
 * @param {(key: string) => string} t
 */
function collectionTypeLabel(type, t) {
  const key = `admin.collections.type.${type}`;
  const label = t(key);
  return label === key ? type : label;
}

/**
 * @param {import('remix/component').Handle<{
 *   collections: Array<{
 *     id: string,
 *     handle: string,
 *     title?: string | null,
 *     collectionType: string,
 *     _count: { products: number },
 *   }>,
 *   total: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminCollectionsPage(handle) {
  return () => {
    const t = getT(handle);
    const { collections, total, page, totalPages, q, search } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.collections.index.title')}
          subtitle={t('admin.collections.index.subtitle')}
          actions={
            <NewLink
              href="/admin/collections/new"
              label={t('admin.collections.index.newButton')}
            />
          }
        />

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.collections.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.collections.index.resultsOne', { count: total })
                : t('admin.collections.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {collections.length === 0 ? (
          <EmptyState
            icon={RectangleStackIcon}
            title={
              q
                ? t('admin.collections.index.emptyTitleSearch')
                : t('admin.collections.index.emptyTitle')
            }
            description={
              q
                ? t('admin.collections.index.emptyDescriptionSearch')
                : t('admin.collections.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/collections/new"
                  label={t('admin.collections.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.collections.index.col.collection')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.collections.index.col.type')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.collections.index.col.products')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.collections.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {collections.map((collection) => {
                const label = collection.title || collection.handle;
                const href = `/admin/collections/${collection.id}`;
                return (
                  <Tr
                    key={collection.id}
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
                          {label}
                        </span>
                        <span className="text-text-muted mt-0.5 block truncate font-mono text-xs font-normal">
                          /{collection.handle}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge
                        tone={
                          collection.collectionType === 'smart'
                            ? 'accent'
                            : 'neutral'
                        }
                      >
                        {collectionTypeLabel(collection.collectionType, t)}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums sm:table-cell"
                    >
                      {collection._count.products}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.collections.index.edit')}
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
 *   collection?: {
 *     id?: string,
 *     handle?: string,
 *     title?: string | null,
 *     description?: string | null,
 *     collectionType?: string,
 *     publishedAt?: string | Date | null,
 *     rules?: { match?: string, conditions?: Array<{ type: string, value?: string }> } | null,
 *     updatedAt?: string | Date,
 *   },
 *   products: Array<{ id: string, title: string, sku?: string | null, selected?: boolean }>,
 *   categories: Array<{ id: string, title: string }>,
 *   tags: Array<{ id: string, name: string }>,
 *   actionData?: { ok?: boolean, error?: string },
 * }>} handle
 */
export function AdminCollectionEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      mode,
      collection = {},
      products,
      categories,
      tags,
      actionData,
    } = handle.props;
    const isCreate = mode === 'create';
    const collectionType = collection.collectionType ?? 'manual';

    const displayTitle = isCreate
      ? t('admin.collections.new.title')
      : collection.title ||
        collection.handle ||
        t('admin.collections.editor.fallbackTitle', {
          id: (collection.id ?? '').slice(0, 8),
        });

    const isPublished = Boolean(collection.publishedAt);
    const updatedDate = collection.updatedAt
      ? new Date(collection.updatedAt).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : null;

    const subtitle = isCreate ? (
      t('admin.collections.new.subtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={isPublished ? 'success' : 'neutral'}>
          {isPublished
            ? t('admin.products.status.published')
            : t('admin.products.status.draft')}
        </Badge>
        <CollectionTypeBadge
          type={collectionType}
          labels={{
            smart: t('admin.collections.type.smart'),
            manual: t('admin.collections.type.manual'),
          }}
        />
        {updatedDate ? (
          <span>
            {t('admin.collections.editor.updated', { date: updatedDate })}
          </span>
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
                {
                  label: t('admin.collections.index.title'),
                  href: '/admin/collections',
                },
                { label: displayTitle },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
        />

        <SuccessAlert
          message={actionData?.ok ? t('admin.collections.editor.saved') : null}
        />
        <ErrorAlert message={actionData?.error} />

        <form method="post" id="collection-editor-form">
          <div className="space-y-12">
            <FormSection
              title={t('admin.collections.editor.detailsTitle')}
              description={t('admin.collections.editor.detailsDescription')}
            >
              <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                <Field
                  className="sm:col-span-4"
                  label={t('admin.collections.edit.handle')}
                  htmlFor="handle"
                >
                  <Input
                    id="handle"
                    name="handle"
                    defaultValue={collection.handle ?? ''}
                    required
                  />
                </Field>

                <Field
                  className="sm:col-span-4"
                  label={t('admin.collections.edit.titleLabel')}
                  htmlFor="title"
                >
                  <Input
                    id="title"
                    name="title"
                    defaultValue={collection.title ?? ''}
                    required
                  />
                </Field>

                <Field
                  className="col-span-full"
                  label={t('admin.collections.edit.description')}
                  htmlFor="description"
                >
                  <Textarea
                    id="description"
                    name="description"
                    rows={3}
                    defaultValue={collection.description ?? ''}
                  />
                </Field>

                <Field
                  className="sm:col-span-3"
                  label={t('admin.collections.edit.collectionType')}
                  htmlFor="collectionType"
                >
                  <Select
                    id="collectionType"
                    name="collectionType"
                    defaultValue={collectionType}
                  >
                    <option value="manual">
                      {t('admin.collections.edit.typeManual')}
                    </option>
                    <option value="smart">
                      {t('admin.collections.edit.typeSmart')}
                    </option>
                  </Select>
                </Field>

                {!isCreate ? (
                  <div className="col-span-full">
                    <label className="text-text flex cursor-pointer items-center gap-3 text-sm/6">
                      <input
                        type="checkbox"
                        name="published"
                        defaultChecked={isPublished}
                        className="border-border text-accent focus:ring-accent bg-surface h-4 w-4 rounded"
                      />
                      {t('admin.collections.edit.published')}
                    </label>
                  </div>
                ) : null}
              </div>
            </FormSection>

            <CollectionItemsSection
              type={collectionType}
              rules={collection.rules}
              products={products}
              categories={categories}
              tags={tags}
              labels={{
                rulesTitle: t('admin.collections.editor.rulesTitle'),
                rulesDescription: t(
                  'admin.collections.editor.rulesDescription'
                ),
                productsTitle: t('admin.collections.editor.productsTitle'),
                productsDescription: t(
                  'admin.collections.editor.productsDescription'
                ),
                products: t('admin.collections.edit.products'),
                noProducts: t('admin.collections.edit.noProducts'),
                matchMode: t('admin.collections.edit.matchMode'),
                matchAll: t('admin.collections.edit.matchAll'),
                matchAny: t('admin.collections.edit.matchAny'),
                ruleType: t('admin.collections.edit.ruleType'),
                ruleTypes: [
                  { value: 'tag', label: t('admin.collections.edit.ruleTag') },
                  {
                    value: 'category',
                    label: t('admin.collections.edit.ruleCategory'),
                  },
                  {
                    value: 'price_min',
                    label: t('admin.collections.edit.rulePriceMin'),
                  },
                  {
                    value: 'price_max',
                    label: t('admin.collections.edit.rulePriceMax'),
                  },
                  {
                    value: 'in_stock',
                    label: t('admin.collections.edit.ruleInStock'),
                  },
                ],
                value: t('admin.collections.edit.value'),
                selectCategory: t('admin.collections.edit.selectCategory'),
                selectTag: t('admin.collections.edit.selectTag'),
                inStock: t('admin.collections.edit.inStock'),
                outOfStock: t('admin.collections.edit.outOfStock'),
                amountPlaceholder: t(
                  'admin.collections.edit.amountPlaceholder'
                ),
                remove: t('admin.collections.edit.remove'),
                addCondition: t('admin.collections.edit.addCondition'),
              }}
            />
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/collections"
          form="collection-editor-form"
          submitLabel={
            isCreate
              ? t('admin.collections.new.create')
              : t('admin.collections.edit.save')
          }
          start={
            isCreate ? null : (
              <form method="post">
                <input type="hidden" name="intent" value="delete" />
                <ConfirmButton
                  message={t('admin.collections.edit.confirmDelete')}
                  className="text-danger hover:text-danger/80 text-sm/6 font-semibold transition-colors"
                >
                  {t('admin.collections.edit.delete')}
                </ConfirmButton>
              </form>
            )
          }
        />
      </div>
    );
  };
}
