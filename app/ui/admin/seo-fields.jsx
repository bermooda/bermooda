// app/ui/admin/seo-fields.jsx
// SEO title and description fields in a bordered panel (port of
// app/components/admin/seo-fields.jsx, same markup and classes).

import { getT } from '#/ui/app-context.jsx';
import { Field, Input, Textarea } from '#/ui/public/form.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   titleFieldName: string,
 *   descriptionFieldName: string,
 *   titleId: string,
 *   descriptionId: string,
 *   titleLabel?: string,
 *   descriptionLabel?: string,
 *   defaultTitle?: string,
 *   defaultDescription?: string,
 *   disabled?: boolean,
 * }>} handle
 */
export function SeoFields(handle) {
  return () => {
    const t = getT(handle);
    const {
      titleFieldName,
      descriptionFieldName,
      titleId,
      descriptionId,
      titleLabel,
      descriptionLabel,
      defaultTitle = '',
      defaultDescription = '',
      disabled,
    } = handle.props;
    return (
      <div className="bg-surface-2/70 border-border rounded-lg border p-4">
        <p className="text-text-muted mb-4 text-xs font-semibold tracking-wide uppercase">
          {t('admin.seoFields.heading')}
        </p>
        <div className="space-y-4">
          <Field
            label={titleLabel ?? t('admin.seoFields.titleLabel')}
            htmlFor={titleId}
          >
            <Input
              id={titleId}
              name={titleFieldName}
              type="text"
              defaultValue={defaultTitle}
              disabled={disabled}
            />
          </Field>
          <Field
            label={descriptionLabel ?? t('admin.seoFields.descriptionLabel')}
            htmlFor={descriptionId}
          >
            <Textarea
              id={descriptionId}
              name={descriptionFieldName}
              rows={2}
              defaultValue={defaultDescription}
              disabled={disabled}
            />
          </Field>
        </div>
      </div>
    );
  };
}
