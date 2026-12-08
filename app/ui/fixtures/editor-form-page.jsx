// app/ui/fixtures/editor-form-page.jsx
// The editor form fixture: what a product editor is made of (locale tabs,
// inputs, a select, a combobox, validation errors, a pending save button),
// built from the UI kit. `npm run visual:ui` compares it with the same form
// rendered from the React admin components.

import { CATEGORIES, LOCALES, STATUSES } from '#/ui/fixtures/editor-form.js';
import { ComboboxField, LocaleFields } from '#/ui/fixtures/public/demos.jsx';
import { Button } from '#/ui/public/button.jsx';
import { Field, Input, Select, Textarea } from '#/ui/public/form.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/** Admin `Card` (app/components/admin/card.jsx). */
const CARD = 'border-border bg-surface rounded-xl border shadow-xs p-4 sm:p-6';

/**
 * Admin `FormSection` (app/components/admin/form-section.jsx).
 *
 * @param {import('remix/component').Handle<{
 *   title: string,
 *   description?: string,
 *   last?: boolean,
 *   children?: import('remix/component').RemixNode,
 * }>} handle
 */
function FormSection(handle) {
  return () => {
    const { title, description, last, children } = handle.props;
    return (
      <div
        className={
          last
            ? 'grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-3'
            : 'border-border grid grid-cols-1 gap-x-8 gap-y-8 border-b pb-12 md:grid-cols-3'
        }
      >
        <div>
          <h2 className="text-text text-base/7 font-semibold">{title}</h2>
          {description ? (
            <p className="text-text-muted mt-1 text-sm/6">{description}</p>
          ) : null}
        </div>
        <div className="min-w-0 md:col-span-2">{children}</div>
      </div>
    );
  };
}

/**
 * @param {import('remix/component').Handle<{
 *   values: import('#/ui/fixtures/editor-form.js').EditorValues,
 *   errors?: Record<string, string>,
 *   pending?: boolean,
 *   saved?: boolean,
 * }>} handle
 */
export function EditorFormPage(handle) {
  return () => {
    const {
      values,
      errors = {},
      pending = false,
      saved = false,
    } = handle.props;
    const panels = Object.fromEntries(
      LOCALES.map((locale) => [
        locale,
        <>
          <Field
            label="Title"
            htmlFor={`title-${locale}`}
            error={errors[`title.${locale}`]}
          >
            <Input
              id={`title-${locale}`}
              name={`title.${locale}`}
              defaultValue={values.title[locale]}
              aria-invalid={errors[`title.${locale}`] ? 'true' : undefined}
            />
          </Field>
          <Field
            label="Description"
            htmlFor={`description-${locale}`}
            hint="Shown on the product page."
          >
            <Textarea
              id={`description-${locale}`}
              name={`description.${locale}`}
              rows={4}
              defaultValue={values.description[locale]}
            />
          </Field>
        </>,
      ])
    );

    return (
      <form id="editor-form" method="post" className="space-y-8">
        {saved ? (
          <p
            role="status"
            data-demo="saved"
            className="text-success text-sm font-medium"
          >
            Saved.
          </p>
        ) : null}
        <div className={CARD}>
          <div className="space-y-12">
            <FormSection
              title="Details"
              description="Title and description, per language."
            >
              <LocaleFields locales={LOCALES} panels={panels} />
            </FormSection>
            <FormSection
              title="Pricing and organization"
              description="Price, status and category."
              last
            >
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                <Field label="Price" htmlFor="price" error={errors.price}>
                  <Input
                    id="price"
                    name="price"
                    inputMode="decimal"
                    defaultValue={values.price}
                    aria-invalid={errors.price ? 'true' : undefined}
                  />
                </Field>
                <Field label="Status" htmlFor="status" error={errors.status}>
                  <Select
                    id="status"
                    name="status"
                    defaultValue={values.status}
                  >
                    {STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field
                  label="Category"
                  htmlFor="category"
                  className="sm:col-span-2"
                >
                  <ComboboxField
                    id="category"
                    name="category"
                    options={CATEGORIES}
                    defaultValue={values.category}
                    placeholder="Search categories"
                  />
                </Field>
              </div>
            </FormSection>
          </div>
        </div>
        <div className="flex justify-end gap-3">
          <Button>Cancel</Button>
          <PendingButton pending={pending}>Save</PendingButton>
        </div>
      </form>
    );
  };
}
