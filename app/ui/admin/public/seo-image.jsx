// app/ui/admin/public/seo-image.jsx
// The social sharing image of the SEO settings (React: `SeoImageUploader`,
// same markup and classes). Picking a file uploads it at once; the trash
// button removes the image. Both post to the settings page (`intent` =
// `upload-seo-image` with `file`, or `remove-seo-image`) through hidden
// forms, and the re-rendered page shows the new image.

import { clientEntry, on, ref } from 'remix/component';

import { ErrorAlert } from '#/ui/admin/public/alert.jsx';
import { UPLOAD_ACCEPT } from '#/ui/admin/public/upload-accept.js';
import { cx } from '#/ui/public/cx.js';
import { PhotoIcon, TrashIcon } from '#/ui/public/icons/outline-24.js';

const UPLOAD_FORM = 'seo-image-upload-form';
const REMOVE_FORM = 'seo-image-remove-form';

/**
 * @param {import('remix/component').Handle<{
 *   imageUrl?: string,
 *   error?: string | null,
 *   labels: {
 *     label: string,
 *     help: string,
 *     alt: string,
 *     remove: string,
 *     uploading: string,
 *     upload: string,
 *     replace: string,
 *   },
 * }>} handle `error`: why the last upload or removal failed
 */
export const SeoImageUploader = clientEntry(
  import.meta.url,
  function SeoImageUploader(handle) {
    let uploading = false;
    let removing = false;
    /** @type {HTMLFormElement | null} */
    let uploadForm = null;

    /**
     * @param {'upload' | 'remove'} kind
     * @param {Promise<unknown>} finished
     * @param {AbortSignal} signal aborted by the next submission
     */
    async function follow(kind, finished, signal) {
      if (kind === 'upload') uploading = true;
      else removing = true;
      handle.update();
      try {
        await finished;
      } catch {
        // The page keeps the image it had.
      }
      if (signal.aborted) return;
      uploading = false;
      removing = false;
      for (const input of uploadForm?.elements ?? []) {
        if (/** @type {HTMLInputElement} */ (input).type === 'file') {
          /** @type {HTMLInputElement} */ (input).value = '';
        }
      }
      handle.update();
    }

    /** A file input that uploads its file as soon as one is picked. */
    const fileInput = () => (
      <input
        type="file"
        name="file"
        accept={UPLOAD_ACCEPT}
        form={UPLOAD_FORM}
        className="sr-only"
        disabled={uploading}
        mix={on('change', (event) => {
          if (event.currentTarget.files?.length) uploadForm?.requestSubmit();
        })}
      />
    );

    return () => {
      const { imageUrl, error, labels } = handle.props;
      return (
        <div>
          <span className="text-text mb-1 block text-sm font-medium">
            {labels.label}
          </span>
          <p className="text-text-muted mb-3 text-xs">{labels.help}</p>
          <ErrorAlert message={uploading || removing ? null : error} />

          {imageUrl ? (
            <div className="border-border bg-surface-2 relative max-w-md overflow-hidden rounded-lg border">
              <img
                src={imageUrl}
                alt={labels.alt}
                className="aspect-[1200/630] w-full object-cover"
              />
              <button
                type="submit"
                form={REMOVE_FORM}
                disabled={removing}
                className="bg-surface/90 text-text hover:text-danger absolute top-2 right-2 rounded-md p-1.5 shadow-sm transition disabled:opacity-50"
                aria-label={labels.remove}
                mix={on('rmx:navigation', (event, signal) =>
                  follow('remove', event.finished, signal)
                )}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <label
              className={cx(
                'has-focus-visible:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 border-border text-text-muted hover:border-accent hover:bg-accent/5 hover:text-accent flex max-w-md cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 transition-colors',
                uploading && 'cursor-wait opacity-60'
              )}
            >
              {uploading ? (
                <span className="text-sm">{labels.uploading}</span>
              ) : (
                <>
                  <PhotoIcon className="h-8 w-8" />
                  <span className="mt-2 text-sm font-medium">
                    {labels.upload}
                  </span>
                </>
              )}
              {fileInput()}
            </label>
          )}

          {imageUrl ? (
            <div className="mt-3">
              <label
                className={cx(
                  'has-focus-visible:outline-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 text-accent inline-flex cursor-pointer items-center gap-1 text-sm hover:underline',
                  uploading && 'cursor-wait opacity-60'
                )}
              >
                {uploading ? labels.uploading : labels.replace}
                {fileInput()}
              </label>
            </div>
          ) : null}

          <form
            id={UPLOAD_FORM}
            method="post"
            encType="multipart/form-data"
            hidden
            mix={[
              ref((node) => {
                uploadForm = node;
              }),
              on('rmx:navigation', (event, signal) =>
                follow('upload', event.finished, signal)
              ),
            ]}
          >
            <input type="hidden" name="intent" value="upload-seo-image" />
          </form>
          <form id={REMOVE_FORM} method="post" hidden>
            <input type="hidden" name="intent" value="remove-seo-image" />
          </form>
        </div>
      );
    };
  }
);
