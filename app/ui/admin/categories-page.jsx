// app/ui/admin/categories-page.jsx
// /admin/categories, /admin/categories/new and /admin/categories/:id (ports
// of app/routes/admin/categories/index.jsx and
// app/components/admin/category-editor.jsx, same markup and classes).

import { Breadcrumbs } from '#/ui/admin/breadcrumbs.jsx';
import { Card } from '#/ui/admin/card.jsx';
import { EditorActions } from '#/ui/admin/editor-actions.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { NewLink } from '#/ui/admin/primary-link.jsx';
import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { CategoryTree } from '#/ui/admin/public/category-tree.jsx';
import { FormSection } from '#/ui/admin/public/form-section.jsx';
import {
  localePanelProps,
  LocaleTabs,
} from '#/ui/admin/public/locale-tabs.jsx';
import { sortableLabels } from '#/ui/admin/sortable-labels.js';
import { getT } from '#/ui/app-context.jsx';
import { cx } from '#/ui/public/cx.js';
import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   tree: import('#/ui/admin/public/category-tree.jsx').CategoryNode[],
 * }>} handle
 */
export function AdminCategoriesPage(handle) {
  return () => {
    const t = getT(handle);
    const { tree } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.categories.index.title')}
          subtitle={
            tree.length === 1
              ? t('admin.categories.index.subtitleOne', { count: tree.length })
              : t('admin.categories.index.subtitle', { count: tree.length })
          }
          actions={
            <NewLink
              href="/admin/categories/new"
              label={t('admin.categories.index.newButton')}
            />
          }
        />

        <Card padded={false} className="overflow-hidden">
          {tree.length === 0 ? (
            <div className="text-text-muted px-4 py-10 text-center text-sm">
              {t('admin.categories.index.empty')}{' '}
              <a
                href="/admin/categories/new"
                className="text-accent hover:underline"
              >
                {t('admin.categories.index.emptyLink')}
              </a>
              .
            </div>
          ) : (
            <CategoryTree
              tree={tree}
              labels={{
                untitled: t('admin.categories.index.untitled'),
                fallbackName: t('admin.categories.index.fallbackName'),
                edit: t('admin.categories.index.edit'),
                delete: t('admin.categories.index.delete'),
                position: t('admin.categories.index.position'),
                childCount: t('admin.categories.index.childCount'),
                childCountOne: t('admin.categories.index.childCountOne'),
                confirmDelete: t('admin.categories.index.confirmDelete'),
                confirmDeleteWithChildren: t(
                  'admin.categories.index.confirmDeleteWithChildren'
                ),
                confirmDeleteWithChildrenOne: t(
                  'admin.categories.index.confirmDeleteWithChildrenOne'
                ),
                sortable: sortableLabels(t),
              }}
            />
          )}
        </Card>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   mode: 'create' | 'edit',
 *   category?: {
 *     enTitle?: string,
 *     translations?: Record<string, { title?: string, metaTitle?: string, metaDescription?: string }>,
 *     slugs?: Record<string, string>,
 *   },
 *   locales?: string[],
 *   allForSelect?: Array<{ id: string, title: string }>,
 *   actionData?: { error?: string },
 * }>} handle
 */
export function AdminCategoryEditorPage(handle) {
  return () => {
    const t = getT(handle);
    const {
      mode,
      category = {},
      locales = [],
      allForSelect = [],
      actionData,
    } = handle.props;
    const isCreate = mode === 'create';
    const activeLocale = locales[0] ?? 'en';

    const displayTitle = isCreate
      ? t('admin.categories.new.title')
      : category.enTitle || t('admin.categories.edit.fallbackTitle');

    return (
      <div className="mx-auto max-w-5xl">
        <PageHeader
          sticky
          breadcrumbs={
            <Breadcrumbs
              items={[
                {
                  label: t('admin.categories.index.title'),
                  href: '/admin/categories',
                },
                {
                  label: isCreate
                    ? t('admin.categories.new.breadcrumb')
                    : displayTitle,
                },
              ]}
            />
          }
          title={displayTitle}
          subtitle={
            isCreate
              ? t('admin.categories.new.subtitle')
              : t('admin.categories.edit.subtitle')
          }
        />

        <ErrorAlert message={actionData?.error} />

        <form method="post" id="category-editor-form">
          {!isCreate
            ? locales.map((locale) => (
                <input
                  key={locale}
                  type="hidden"
                  name="locales[]"
                  value={locale}
                />
              ))
            : null}

          <div className="space-y-12">
            {isCreate ? (
              <FormSection
                title={t('admin.categories.new.cardTitle')}
                description={t('admin.categories.new.cardDescription')}
                last
              >
                <div className="grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6">
                  <Field
                    className="sm:col-span-3"
                    label={t('admin.categories.new.nameEn')}
                    htmlFor="category-title"
                  >
                    <Input
                      id="category-title"
                      type="text"
                      name="title"
                      required
                      placeholder={t('admin.categories.new.namePlaceholder')}
                    />
                  </Field>
                  <Field
                    className="sm:col-span-3"
                    label={t('admin.categories.new.slugEn')}
                    htmlFor="category-slug"
                  >
                    <Input
                      id="category-slug"
                      type="text"
                      name="slug"
                      placeholder={t('admin.categories.new.slugPlaceholder')}
                    />
                  </Field>
                  <Field
                    className="sm:col-span-3"
                    label={t('admin.categories.new.parent')}
                    htmlFor="category-parent"
                  >
                    <Select
                      id="category-parent"
                      name="parentId"
                      defaultValue=""
                    >
                      <option value="">
                        {t('admin.categories.new.parentNone')}
                      </option>
                      {allForSelect.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.title}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </FormSection>
            ) : (
              <FormSection
                title={t('admin.categories.edit.cardTitle')}
                description={t('admin.categories.edit.cardDescription')}
                last
              >
                <LocaleTabs
                  locales={locales}
                  active={activeLocale}
                  label={t('admin.chrome.contentLanguage')}
                />

                {locales.map((locale) => (
                  <div
                    key={locale}
                    {...localePanelProps(locale)}
                    className={cx(
                      'mt-6 grid max-w-2xl grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-6',
                      locale !== activeLocale && 'hidden'
                    )}
                  >
                    <Field
                      className="sm:col-span-3"
                      label={t('admin.categories.edit.titleLocale', {
                        locale,
                      })}
                      htmlFor={`title-${locale}`}
                    >
                      <Input
                        id={`title-${locale}`}
                        type="text"
                        name={`title[${locale}]`}
                        defaultValue={
                          category.translations?.[locale]?.title ?? ''
                        }
                        placeholder={t(
                          'admin.categories.edit.titlePlaceholder'
                        )}
                      />
                    </Field>
                    <Field
                      className="sm:col-span-3"
                      label={t('admin.categories.edit.slugLocale', {
                        locale,
                      })}
                      htmlFor={`slug-${locale}`}
                    >
                      <Input
                        id={`slug-${locale}`}
                        type="text"
                        name={`slug[${locale}]`}
                        defaultValue={category.slugs?.[locale] ?? ''}
                        placeholder={t('admin.categories.edit.slugPlaceholder')}
                      />
                    </Field>
                    <Field
                      className="col-span-full"
                      label={t('admin.categories.edit.metaTitle', { locale })}
                      htmlFor={`metaTitle-${locale}`}
                    >
                      <Input
                        id={`metaTitle-${locale}`}
                        type="text"
                        name={`metaTitle[${locale}]`}
                        defaultValue={
                          category.translations?.[locale]?.metaTitle ?? ''
                        }
                      />
                    </Field>
                    <Field
                      className="col-span-full"
                      label={t('admin.categories.edit.metaDescription', {
                        locale,
                      })}
                      htmlFor={`metaDescription-${locale}`}
                    >
                      <Textarea
                        id={`metaDescription-${locale}`}
                        name={`metaDescription[${locale}]`}
                        rows={2}
                        defaultValue={
                          category.translations?.[locale]?.metaDescription ?? ''
                        }
                      />
                    </Field>
                  </div>
                ))}
              </FormSection>
            )}
          </div>
        </form>

        <EditorActions
          cancelHref="/admin/categories"
          form="category-editor-form"
          submitLabel={
            isCreate
              ? t('admin.categories.new.create')
              : t('admin.categories.edit.save')
          }
        />
      </div>
    );
  };
}
