// app/ui/admin/products-page.jsx
// /admin/products, /admin/products/new, /admin/products/:id and
// /admin/products/:id/merchandising (ports of
// app/routes/admin/products/{index,$id/merchandising}.jsx and
// app/components/admin/product-editor.jsx, same markup and classes).

import {
  centsToInputValue,
  currencyInputStep,
} from '#/core/currency/format.js';

import { Badge } from '#/ui/admin/badge.jsx';
import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { EmptyState } from '#/ui/admin/empty-state.jsx';
import { mediaError } from '#/ui/admin/media-error.js';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { Pagination } from '#/ui/admin/pagination.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert, SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { AutoSlugField } from '#/ui/admin/public/auto-slug-field.jsx';
import { CategoryPicker } from '#/ui/admin/public/category-picker.jsx';
import { ConfirmButton } from '#/ui/admin/public/confirm-button.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import {
  localePanelProps,
  LocaleTabs,
} from '#/ui/admin/public/locale-tabs.jsx';
import {
  ProductMedia,
  ProductMediaForms,
} from '#/ui/admin/public/product-media.jsx';
import { ProductOptions } from '#/ui/admin/public/product-options.jsx';
import { SlugField } from '#/ui/admin/public/slug-field.jsx';
import { Table, TBody, Td, Th, THead, Tr } from '#/ui/admin/public/table.jsx';
import { SearchField } from '#/ui/admin/search-field.jsx';
import { SeoFields } from '#/ui/admin/seo-fields.jsx';
import { AdminSlotBlocks } from '#/ui/admin/slot-blocks.jsx';
import { Stat } from '#/ui/admin/stat.jsx';
import { Toolbar, ToolbarGroup } from '#/ui/admin/toolbar.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Textarea } from '#/ui/public/form.jsx';
import { CubeIcon } from '#/ui/public/icons/outline-24.js';
import { PendingButton } from '#/ui/public/pending-button.jsx';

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
 * @param {{ title?: string | null, slug?: string | null, idPrefix: string }} row
 */
function productLabel(row) {
  return row.title || row.slug || `${row.idPrefix}…`;
}

/**
 * @param {import('remix/component').Handle<{
 *   rows: Array<{
 *     id: string,
 *     idPrefix: string,
 *     title?: string | null,
 *     slug?: string | null,
 *     published: boolean,
 *     variantCount: number,
 *     categories: Array<{ id: string, title: string }>,
 *     createdAt: string | Date,
 *   }>,
 *   total: number,
 *   publishedCount: number,
 *   draftCount: number,
 *   page: number,
 *   totalPages: number,
 *   q: string,
 *   search: string,
 * }>} handle `search` is the request's query string (kept by paging)
 */
export function AdminProductsPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      rows,
      total,
      publishedCount,
      draftCount,
      page,
      totalPages,
      q,
      search,
    } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.products.index.title')}
          subtitle={t('admin.products.index.subtitle')}
          actions={
            <NewLink
              href="/admin/products/new"
              label={t('admin.products.index.newButton')}
            />
          }
        />

        <div className="mb-6 grid gap-3 sm:grid-cols-3">
          <Stat label={t('admin.products.index.stat.total')} value={total} />
          <Stat
            label={t('admin.products.index.stat.published')}
            value={publishedCount}
          />
          <Stat
            label={t('admin.products.index.stat.drafts')}
            value={draftCount}
          />
        </div>

        <Toolbar className="border-border mb-4 rounded-xl border shadow-xs sm:px-4">
          <SearchField
            defaultValue={q}
            placeholder={t('admin.products.index.searchPlaceholder')}
            formClassName="w-full sm:max-w-sm"
          />
          <ToolbarGroup>
            <span className="text-text-muted text-sm">
              {total === 1
                ? t('admin.products.index.resultsOne', { count: total })
                : t('admin.products.index.results', { count: total })}
            </span>
          </ToolbarGroup>
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState
            icon={CubeIcon}
            title={t('admin.products.index.emptyTitle')}
            description={
              q
                ? t('admin.products.index.emptyDescriptionSearch')
                : t('admin.products.index.emptyDescription')
            }
            action={
              q ? null : (
                <NewLink
                  variant="empty"
                  href="/admin/products/new"
                  label={t('admin.products.index.newButton')}
                />
              )
            }
          />
        ) : (
          <Table variant="sticky" className="mt-2">
            <THead sticky>
              <tr>
                <Th sticky className="py-3.5 pr-3 pl-1 sm:pl-0">
                  {t('admin.products.index.col.product')}
                </Th>
                <Th sticky className="px-3 py-3.5">
                  {t('admin.products.index.col.status')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 sm:table-cell">
                  {t('admin.products.index.col.variants')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 lg:table-cell">
                  {t('admin.products.index.col.categories')}
                </Th>
                <Th sticky className="hidden px-3 py-3.5 md:table-cell">
                  {t('admin.products.index.col.created')}
                </Th>
                <Th sticky className="py-3.5 pr-1 pl-3 sm:pr-0">
                  <span className="sr-only">
                    {t('admin.products.index.col.edit')}
                  </span>
                </Th>
              </tr>
            </THead>
            <TBody sticky>
              {rows.map((row) => {
                const label = productLabel(row);
                const href = `/admin/products/${row.id}`;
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
                          {row.slug ?? row.idPrefix}
                        </span>
                      </span>
                    </Td>
                    <Td sticky className="px-3 py-4">
                      <Badge tone={row.published ? 'success' : 'neutral'}>
                        {row.published
                          ? t('admin.products.status.published')
                          : t('admin.products.status.draft')}
                      </Badge>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums sm:table-cell"
                    >
                      {row.variantCount}
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 whitespace-normal lg:table-cell"
                    >
                      <div className="flex max-w-xs flex-wrap gap-1">
                        {row.categories.length === 0 ? (
                          <span className="text-text-muted text-xs">—</span>
                        ) : (
                          row.categories.map((c) => (
                            <Badge key={c.id} tone="accent">
                              {c.title}
                            </Badge>
                          ))
                        )}
                      </div>
                    </Td>
                    <Td
                      sticky
                      className="hidden px-3 py-4 tabular-nums md:table-cell"
                    >
                      {formatDate(row.createdAt)}
                    </Td>
                    <Td
                      sticky
                      className="py-4 pr-1 pl-3 text-right text-sm font-medium sm:pr-0"
                    >
                      <a
                        href={href}
                        className="text-accent hover:text-accent-hover"
                      >
                        {t('admin.products.index.edit')}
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
 * The per-currency price grid of all variants (React: `VariantPriceGrid`).
 *
 * @param {import('remix/component').Handle<{
 *   variants: Array<{
 *     id: string,
 *     sku: string,
 *     inventoryCount: number,
 *     prices: Record<string, { priceCents?: number, comparePriceCents?: number | string }>,
 *   }>,
 *   currencies: string[],
 * }>} handle
 */
function VariantPriceGrid(handle) {
  return () => {
    const t = getT(handle);
    const { variants, currencies } = handle.props;

    return (
      <div className="border-border min-w-0 overflow-hidden rounded-lg border">
        <div className="overflow-x-auto">
          <table className="divide-border w-max divide-y text-sm">
            <thead className="bg-surface-2/60">
              <tr>
                <Th className="px-3 py-2 whitespace-nowrap">
                  {t('admin.products.editor.colSku')}
                </Th>
                <Th className="px-3 py-2 whitespace-nowrap">
                  {t('admin.products.editor.colInventory')}
                </Th>
                {currencies.flatMap((cur) => [
                  <Th
                    key={`${cur}-price`}
                    className="px-3 py-2 whitespace-nowrap"
                  >
                    {t('admin.products.editor.colPrice', { currency: cur })}
                  </Th>,
                  <Th
                    key={`${cur}-compare`}
                    className="px-3 py-2 whitespace-nowrap"
                  >
                    {t('admin.products.editor.colCompare', { currency: cur })}
                  </Th>,
                ])}
              </tr>
            </thead>
            <tbody className="divide-border bg-surface [&>tr:hover]:bg-surface-2/40 divide-y">
              {variants.map((variant) => (
                <tr key={variant.id}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Input
                      name={`variant[${variant.id}][sku]`}
                      aria-label={t('admin.products.editor.colSku')}
                      defaultValue={variant.sku}
                      placeholder={t('admin.products.editor.skuPlaceholder')}
                      className="w-24"
                    />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Input
                      type="number"
                      name={`variant[${variant.id}][inventoryCount]`}
                      aria-label={`${t('admin.products.editor.colInventory')} ${variant.sku ?? ''}`.trim()}
                      defaultValue={variant.inventoryCount}
                      min={0}
                      className="w-16"
                    />
                  </td>
                  {currencies.flatMap((cur) => {
                    const priceData = variant.prices[cur];
                    return [
                      <td
                        key={`${cur}-price`}
                        className="px-3 py-2 whitespace-nowrap"
                      >
                        <Input
                          type="number"
                          name={`price[${variant.id}][${cur}]`}
                          aria-label={`${t('admin.products.editor.colPrice', { currency: cur })} ${variant.sku ?? ''}`.trim()}
                          defaultValue={
                            priceData?.priceCents != null
                              ? centsToInputValue(priceData.priceCents, cur)
                              : ''
                          }
                          min={0}
                          step={currencyInputStep(cur)}
                          placeholder={centsToInputValue(0, cur)}
                          className="w-20"
                        />
                      </td>,
                      <td
                        key={`${cur}-compare`}
                        className="px-3 py-2 whitespace-nowrap"
                      >
                        <Input
                          type="number"
                          name={`comparePrice[${variant.id}][${cur}]`}
                          aria-label={`${t('admin.products.editor.colCompare', { currency: cur })} ${variant.sku ?? ''}`.trim()}
                          defaultValue={
                            priceData?.comparePriceCents
                              ? centsToInputValue(
                                  priceData.comparePriceCents,
                                  cur
                                )
                              : ''
                          }
                          min={0}
                          step={currencyInputStep(cur)}
                          placeholder="—"
                          className="w-20"
                        />
                      </td>,
                    ];
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {variants.length === 0 ? (
          <p className="text-text-muted py-8 text-center text-sm">
            {t('admin.products.editor.noVariants')}
          </p>
        ) : null}
      </div>
    );
  };
}

/**
 * @typedef {{
 *   ok?: boolean,
 *   intent?: string,
 *   error?: string,
 * }} ProductActionData
 */

/**
 * The product editor, for a new product (`create`) or an existing one
 * (`edit`).
 *
 * @param {import('remix/component').Handle<{
 *   mode: 'create' | 'edit',
 *   product: {
 *     id: string | null,
 *     publishedAt: string | null,
 *     createdAt: string,
 *     variants: any[],
 *     options: any[],
 *     selectedCategoryIds: string[],
 *     media: Array<{ mediaId: string, url: string, altText?: string | null }>,
 *   },
 *   locales: string[],
 *   currencies: string[],
 *   translationMap: Record<string, Record<string, string>>,
 *   slugMap: Record<string, string>,
 *   allCategories: Array<{ id: string, title: string }>,
 *   actionData?: ProductActionData,
 *   slotBlocks?: { pluginId: string, component: Function }[],
 * }>} handle `slotBlocks`: the `product.editor` plugin blocks
 */
export function AdminProductEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      mode,
      product,
      locales,
      currencies,
      translationMap,
      slugMap,
      allCategories,
      actionData,
      slotBlocks = [],
    } = handle.props;
    const primaryLocale = locales[0] ?? 'en';
    const isCreate = mode === 'create';
    const isPublished = product.publishedAt !== null;
    // Media results show in the media grid (React: the uploader's fetcher).
    const mediaIntent =
      actionData?.intent === 'upload-media' ||
      actionData?.intent === 'delete-media';

    const displayTitle = isCreate
      ? t('admin.products.index.newButton')
      : translationMap[primaryLocale]?.title ||
        slugMap[primaryLocale] ||
        t('admin.products.editor.fallbackTitle', {
          id: (product.id ?? '').slice(0, 8),
        });

    const createdDate = new Date(product.createdAt).toLocaleDateString(
      'en-US',
      { month: 'long', day: 'numeric', year: 'numeric' }
    );

    const subtitle = isCreate ? (
      t('admin.products.editor.createSubtitle')
    ) : (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge tone={isPublished ? 'success' : 'neutral'}>
          {isPublished
            ? t('admin.products.status.published')
            : t('admin.products.status.draft')}
        </Badge>
        <span>{t('admin.products.editor.created', { date: createdDate })}</span>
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
                  label: t('admin.products.index.title'),
                  href: '/admin/products',
                },
                { label: displayTitle },
              ]}
            />
          }
          title={displayTitle}
          subtitle={subtitle}
          actions={
            isCreate ? null : (
              <form method="post">
                <input type="hidden" name="intent" value="save" />
                <input
                  type="hidden"
                  name="publishedAt"
                  value={isPublished ? 'unpublish' : 'publish'}
                />
                {locales.map((l) => (
                  <input key={l} type="hidden" name="locales[]" value={l} />
                ))}
                <Button
                  type="submit"
                  variant={isPublished ? 'secondary' : 'primary'}
                >
                  {isPublished
                    ? t('admin.products.editor.unpublish')
                    : t('admin.products.editor.publish')}
                </Button>
              </form>
            )
          }
        />

        <AdminSlotBlocks blocks={slotBlocks} slotProps={{ product, mode }} />

        <SuccessAlert
          message={
            actionData?.ok && actionData?.intent === 'save'
              ? t('admin.products.editor.saved')
              : null
          }
        />
        <ErrorAlert message={mediaIntent ? null : actionData?.error} />

        <form method="post" id="product-editor-form">
          <input
            type="hidden"
            name="intent"
            value={isCreate ? 'create' : 'save'}
          />

          <div className="space-y-12">
            <FormSection
              title={t('admin.products.editor.contentTitle')}
              description={t('admin.products.editor.contentDescription')}
            >
              <LocaleTabs
                locales={locales}
                active={primaryLocale}
                label={t('admin.chrome.contentLanguage')}
                shownClass="block"
              />
              {locales.map((locale) => {
                const fields = translationMap[locale] ?? {};
                const isPrimary = locale === primaryLocale;
                const slugProps = {
                  id: `slug-${locale}`,
                  name: `slug[${locale}]`,
                  label: t('admin.products.editor.slugLabel', { locale }),
                  hint: isPrimary
                    ? t('admin.products.editor.slugHint')
                    : undefined,
                  defaultValue: slugMap[locale] ?? '',
                  placeholder: t('admin.products.editor.slugPlaceholder'),
                };
                return (
                  <div
                    key={locale}
                    {...localePanelProps(locale)}
                    className={isPrimary ? 'block' : 'hidden'}
                  >
                    <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 pt-6 sm:grid-cols-6">
                      <input type="hidden" name="locales[]" value={locale} />

                      <Field
                        className="sm:col-span-4"
                        label={t('admin.products.editor.titleLabel')}
                        htmlFor={`title-${locale}`}
                      >
                        <Input
                          id={`title-${locale}`}
                          name={`translation[${locale}][title]`}
                          defaultValue={fields.title ?? ''}
                          autoFocus={isPrimary}
                        />
                      </Field>

                      <div className="sm:col-span-4">
                        {isPrimary ? (
                          <AutoSlugField
                            {...slugProps}
                            titleId={`title-${locale}`}
                          />
                        ) : (
                          <SlugField {...slugProps} />
                        )}
                      </div>

                      <Field
                        className="col-span-full"
                        label={t('admin.products.editor.descriptionLabel')}
                        htmlFor={`description-${locale}`}
                      >
                        <Textarea
                          id={`description-${locale}`}
                          name={`translation[${locale}][description]`}
                          defaultValue={fields.description ?? ''}
                          rows={4}
                        />
                      </Field>

                      <div className="col-span-full">
                        <SeoFields
                          titleFieldName={`translation[${locale}][seoTitle]`}
                          descriptionFieldName={`translation[${locale}][seoDescription]`}
                          titleId={`seo-title-${locale}`}
                          descriptionId={`seo-desc-${locale}`}
                          defaultTitle={fields.seoTitle ?? ''}
                          defaultDescription={fields.seoDescription ?? ''}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </FormSection>

            <FormSection
              title={t('admin.products.editor.optionsTitle')}
              description={t('admin.products.editor.optionsDescription')}
            >
              <div className="max-w-2xl">
                <ProductOptions
                  options={product.options}
                  labels={{
                    optionNamePlaceholder: t(
                      'admin.products.editor.optionNamePlaceholder'
                    ),
                    removeOption: t('admin.products.editor.removeOption'),
                    valuePlaceholder: t(
                      'admin.products.editor.valuePlaceholder'
                    ),
                    removeValue: t('admin.products.editor.removeValue'),
                    addValue: t('admin.products.editor.addValue'),
                    addOption: t('admin.products.editor.addOption'),
                  }}
                />
              </div>
            </FormSection>

            <FormSection
              title={t('admin.products.editor.variantsTitle')}
              description={t('admin.products.editor.variantsDescription')}
            >
              {currencies.map((c) => (
                <input key={c} type="hidden" name="currencies[]" value={c} />
              ))}
              <VariantPriceGrid
                variants={product.variants}
                currencies={currencies}
              />
            </FormSection>

            <FormSection
              title={t('admin.products.editor.categoriesTitle')}
              description={t('admin.products.editor.categoriesDescription')}
            >
              <div className="max-w-2xl">
                <CategoryPicker
                  allCategories={allCategories}
                  selectedIds={product.selectedCategoryIds}
                  emptyLabel={t('admin.products.editor.noCategories')}
                />
              </div>
            </FormSection>

            <FormSection
              title={t('admin.products.editor.mediaTitle')}
              description={t('admin.products.editor.mediaDescription')}
              last
            >
              <div className="max-w-2xl">
                <ProductMedia
                  media={product.media.map(({ mediaId, url, altText }) => ({
                    mediaId,
                    url,
                    altText,
                  }))}
                  error={
                    mediaError(t, actionData, 'upload-media') ??
                    mediaError(t, actionData, 'delete-media')
                  }
                  disabled={isCreate}
                  disabledMessage={t('admin.products.editor.mediaDisabled')}
                  labels={{
                    deleteImage: t('admin.products.editor.deleteImage'),
                    uploading: t('admin.products.editor.uploading'),
                    addImage: t('admin.products.editor.addImage'),
                  }}
                />
              </div>
            </FormSection>
          </div>
        </form>

        {isCreate ? null : <ProductMediaForms />}

        <EditorActions
          cancelHref="/admin/products"
          form="product-editor-form"
          submitLabel={
            isCreate
              ? t('admin.products.editor.create')
              : t('admin.products.editor.save')
          }
          start={
            isCreate ? null : (
              <form method="post">
                <input type="hidden" name="intent" value="delete" />
                <ConfirmButton
                  message={t('admin.products.editor.confirmDelete')}
                  className="text-danger hover:text-danger/80 text-sm/6 font-semibold transition-colors"
                >
                  {t('admin.products.editor.delete')}
                </ConfirmButton>
              </form>
            )
          }
        />
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   product: { id: string, title?: string | null },
 *   attributes: Array<{
 *     id: string,
 *     name: string,
 *     values: Array<{ value: string }>,
 *   }>,
 *   related: Array<{ relatedId: string }>,
 * }>} handle
 */
export function AdminProductMerchandisingPage(handle) {
  return () => {
    const t = getT(handle);
    const { product, attributes, related } = handle.props;
    const productTitle =
      product.title ??
      t('admin.products.editor.fallbackTitle', { id: product.id });

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.products.index.title'),
                  href: '/admin/products',
                },
                {
                  label: productTitle,
                  href: `/admin/products/${product.id}`,
                },
                { label: t('admin.products.merchandising.pageTitle') },
              ]}
            />
          }
          title={t('admin.products.merchandising.pageTitle')}
          subtitle={t('admin.products.merchandising.subtitle')}
        />

        <div className="space-y-12">
          <FormSection
            title={t('admin.products.merchandising.attributesHeading')}
            description={t(
              'admin.products.merchandising.attributesDescription'
            )}
          >
            <ul className="border-border divide-border mb-6 divide-y rounded-md border">
              {attributes.length === 0 ? (
                <li className="text-text-muted px-3 py-2 text-sm">
                  {t('admin.products.merchandising.noAttributes')}
                </li>
              ) : (
                attributes.map((attr) => (
                  <li
                    key={attr.id}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <span className="text-text text-sm">
                      <span className="font-medium">{attr.name}</span>
                      <span className="text-text-muted">
                        : {attr.values.map((v) => v.value).join(', ')}
                      </span>
                    </span>
                    <form method="post">
                      <input
                        type="hidden"
                        name="intent"
                        value="deleteAttribute"
                      />
                      <input type="hidden" name="attributeId" value={attr.id} />
                      <button
                        type="submit"
                        className="text-danger hover:text-danger/80 text-sm font-semibold"
                      >
                        {t('admin.products.merchandising.delete')}
                      </button>
                    </form>
                  </li>
                ))
              )}
            </ul>
            <form
              method="post"
              className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6"
            >
              <input type="hidden" name="intent" value="addAttribute" />
              <Field
                label={t('admin.products.merchandising.name')}
                htmlFor="name"
                className="sm:col-span-3"
              >
                <Input id="name" name="name" required />
              </Field>
              <Field
                label={t('admin.products.merchandising.values')}
                htmlFor="values"
                className="sm:col-span-3"
              >
                <Input
                  id="values"
                  name="values"
                  placeholder={t(
                    'admin.products.merchandising.valuesPlaceholder'
                  )}
                />
              </Field>
              <div className="sm:col-span-6">
                <PendingButton>
                  {t('admin.products.merchandising.addAttribute')}
                </PendingButton>
              </div>
            </form>
          </FormSection>

          <FormSection
            title={t('admin.products.merchandising.relatedHeading')}
            description={t('admin.products.merchandising.relatedDescription')}
            last
          >
            <form
              method="post"
              className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6"
            >
              <input type="hidden" name="intent" value="setRelated" />
              <Field
                label={t('admin.products.merchandising.relatedIds')}
                htmlFor="relatedIds"
                className="col-span-full"
              >
                <Input
                  id="relatedIds"
                  name="relatedIds"
                  defaultValue={related.map((r) => r.relatedId).join(', ')}
                />
              </Field>
              <div className="sm:col-span-6">
                <PendingButton>
                  {t('admin.products.merchandising.saveRelated')}
                </PendingButton>
              </div>
            </form>
          </FormSection>
        </div>
      </div>
    );
  };
}
