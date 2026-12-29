// app/ui/admin/public/product-media.jsx
// The media grid of the product editor (React: `MediaUploader` in
// `ProductEditor`, same markup and classes). Picking a file uploads it at
// once; an image's trash button removes it. Both post to the product page
// (`intent` = `upload-media` with `file`, or `delete-media` with `mediaId`)
// through the forms `ProductMediaForms` renders outside the editor form (a
// form cannot nest), and the re-rendered page shows the new grid.

import { clientEntry, on } from 'remix/component';

import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { UPLOAD_ACCEPT } from '#/ui/admin/public/upload-accept.js';
import { cx } from '#/ui/public/cx.js';
import { PhotoIcon, TrashIcon } from '#/ui/public/icons/outline-24.js';

const UPLOAD_FORM = 'product-media-upload-form';
const DELETE_FORM = 'product-media-delete-form';

/**
 * The hidden forms the media grid posts through. Render them outside the
 * editor form.
 *
 * @param {import('remix/component').Handle<{}>} _handle
 */
export function ProductMediaForms(_handle) {
  return () => (
    <>
      <form id={UPLOAD_FORM} method="post" encType="multipart/form-data" hidden>
        <input type="hidden" name="intent" value="upload-media" />
      </form>
      <form id={DELETE_FORM} method="post" hidden>
        <input type="hidden" name="intent" value="delete-media" />
      </form>
    </>
  );
}

/**
 * @param {import('remix/component').Handle<{
 *   media: Array<{ mediaId: string, url: string, altText?: string | null }>,
 *   error?: string | null,
 *   disabled?: boolean,
 *   disabledMessage?: string,
 *   labels: { deleteImage: string, uploading: string, addImage: string },
 * }>} handle `error`: why the last upload or removal failed
 */
export const ProductMedia = clientEntry(
  import.meta.url,
  function ProductMedia(handle) {
    let uploading = false;

    /**
     * @param {Promise<unknown>} finished
     * @param {AbortSignal} signal aborted by the next submission
     */
    async function followUpload(finished, signal) {
      uploading = true;
      handle.update();
      try {
        await finished;
      } catch {
        // The page keeps the grid it had.
      }
      if (signal.aborted) return;
      uploading = false;
      const input = /** @type {HTMLInputElement | null} */ (
        document.querySelector(`input[type=file][form="${UPLOAD_FORM}"]`)
      );
      if (input) input.value = '';
      handle.update();
    }

    handle.queueTask(() => {
      /** @type {AbortController | null} */
      let current = null;
      document.getElementById(UPLOAD_FORM)?.addEventListener(
        'rmx:navigation',
        (event) => {
          current?.abort();
          current = new AbortController();
          followUpload(/** @type {any} */ (event).finished, current.signal);
        },
        { signal: handle.signal }
      );
    });

    return () => {
      const { media, error, disabled, disabledMessage, labels } = handle.props;

      if (disabled) {
        return (
          <div className="border-border text-text-muted rounded-lg border border-dashed px-4 py-8 text-center text-sm">
            {disabledMessage}
          </div>
        );
      }

      return (
        <div>
          <ErrorAlert message={uploading ? null : error} />
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-3">
            {media.map((item) => (
              <div
                key={item.mediaId}
                className="group border-border bg-surface-2 relative aspect-square overflow-hidden rounded-lg border"
              >
                <img
                  src={item.url}
                  alt={item.altText || ''}
                  className="h-full w-full object-cover"
                />
                <button
                  type="submit"
                  form={DELETE_FORM}
                  name="mediaId"
                  value={item.mediaId}
                  className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  aria-label={labels.deleteImage}
                >
                  <TrashIcon className="h-5 w-5 text-white" />
                </button>
              </div>
            ))}

            <label
              className={cx(
                'has-focus-visible:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 border-border text-text-muted hover:border-accent hover:bg-accent/5 hover:text-accent flex aspect-square cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed transition-colors',
                uploading && 'cursor-wait opacity-60'
              )}
            >
              {uploading ? (
                <span className="text-xs">{labels.uploading}</span>
              ) : (
                <>
                  <PhotoIcon className="h-6 w-6" />
                  <span className="mt-2 text-xs font-medium">
                    {labels.addImage}
                  </span>
                </>
              )}
              <input
                type="file"
                name="file"
                accept={UPLOAD_ACCEPT}
                form={UPLOAD_FORM}
                className="sr-only"
                disabled={uploading}
                mix={on('change', (event) => {
                  if (!event.currentTarget.files?.length) return;
                  /** @type {HTMLFormElement | null} */ (
                    document.getElementById(UPLOAD_FORM)
                  )?.requestSubmit();
                })}
              />
            </label>
          </div>
        </div>
      );
    };
  }
);
