// app/core/storage/errors.js
// Why an upload was refused: stable codes with their English message, which
// the admin API answers. The admin pages translate the codes
// (`#/ui/admin/media-error.js`).

export const UPLOAD_ERRORS = {
  FILE_REQUIRED: 'No file provided.',
  UNSUPPORTED_FILE_TYPE:
    'This file type is not supported. Upload a JPEG, PNG, WebP, GIF or AVIF image.',
  INVALID_IMAGE: 'The image is damaged and cannot be read.',
  IMAGE_TOO_LARGE: 'The image has too many pixels. The limit is 64 megapixels.',
};

/** Codes with a status of their own; the media API answers 400 or 422 otherwise. */
const STATUS = { UNSUPPORTED_FILE_TYPE: 415 };

/**
 * @param {keyof typeof UPLOAD_ERRORS} code
 * @param {unknown} [cause]
 */
export function uploadError(code, cause) {
  return Object.assign(new Error(UPLOAD_ERRORS[code], { cause }), {
    code,
    ...(STATUS[code] ? { status: STATUS[code] } : {}),
  });
}
