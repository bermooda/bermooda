// app/ui/admin/media-error.js

/** The message of each upload error code (`#/core/storage/errors.js` and the storage client). */
const MESSAGE_KEYS = {
  FILE_REQUIRED: 'admin.media.errors.fileRequired',
  UNSUPPORTED_FILE_TYPE: 'admin.media.errors.unsupportedType',
  INVALID_IMAGE: 'admin.media.errors.invalidImage',
  IMAGE_TOO_LARGE: 'admin.media.errors.tooLarge',
  STORAGE_NOT_CONFIGURED: 'admin.media.errors.storageNotConfigured',
  STORAGE_FAILED: 'admin.media.errors.storageFailed',
};

/**
 * Why the image upload or removal that `intent` posts failed, in the admin's
 * language, or `null` when the last post was something else or worked.
 *
 * @param {(key: string) => string} t
 * @param {{ ok?: boolean, intent?: string, error?: string, code?: string } | undefined} actionData
 * @param {string} intent
 * @returns {string | null}
 */
export function mediaError(t, actionData, intent) {
  if (actionData?.ok !== false || actionData.intent !== intent) return null;
  const key = MESSAGE_KEYS[actionData.code ?? ''];
  return key ? t(key) : (actionData.error ?? null);
}
