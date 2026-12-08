// app/ui/admin/public/auto-slug-field.jsx
// A slug field that follows a title input (React: `LocaleEditor` in
// `ProductEditor`, same markup and classes): typing in the title
// (`titleId`) fills the slug with its slugified text until the slug is
// edited by hand. A slug that already has a value counts as edited.

import { clientEntry } from 'remix/component';

import { SlugField } from '#/ui/admin/public/slug-field.jsx';
import { slugify } from '#/ui/public/slugify.js';

/**
 * @param {import('remix/component').Handle<{
 *   id: string,
 *   name: string,
 *   titleId: string,
 *   label?: string,
 *   hint?: string,
 *   defaultValue?: string,
 *   placeholder?: string,
 * }>} handle
 */
export const AutoSlugField = clientEntry(
  import.meta.url,
  function AutoSlugField(handle) {
    let serverValue = handle.props.defaultValue ?? '';
    let manual = Boolean(serverValue);

    handle.queueTask(() => {
      document.addEventListener(
        'input',
        (event) => {
          const target = /** @type {HTMLInputElement} */ (event.target);
          if (target?.id === handle.props.id) {
            manual = true;
          } else if (target?.id === handle.props.titleId && !manual) {
            const slug = /** @type {HTMLInputElement | null} */ (
              document.getElementById(handle.props.id)
            );
            if (slug) slug.value = slugify(target.value);
          }
        },
        { signal: handle.signal }
      );
    });

    return () => {
      // A new page from the server (after a save) has its own slug.
      if ((handle.props.defaultValue ?? '') !== serverValue) {
        serverValue = handle.props.defaultValue ?? '';
        manual = Boolean(serverValue);
      }
      const { titleId: _titleId, ...props } = handle.props;
      return <SlugField {...props} />;
    };
  }
);
