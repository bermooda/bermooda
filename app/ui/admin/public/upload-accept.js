// app/ui/admin/public/upload-accept.js

/**
 * The image types an upload takes (`processImage` in `app/core/storage` checks
 * the file itself). Named types, not `image/*`: iPhones then convert their
 * HEIC photos to JPEG.
 */
export const UPLOAD_ACCEPT =
  'image/jpeg,image/png,image/webp,image/gif,image/avif';
