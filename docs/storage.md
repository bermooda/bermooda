# Storage

bermooda uses S3-compatible object storage for product media and other uploads. Storage is **manually configured** — the app reads explicit environment variables; it does not auto-provision buckets.

## Environment variables

| Variable             | Description                                                                  | Example                                   |
| -------------------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| `STORAGE_ENDPOINT`   | S3-compatible endpoint URL                                                   | `https://s3.amazonaws.com`                |
| `STORAGE_REGION`     | Bucket region, part of the signature (default `auto`, as Cloudflare R2 uses) | `us-east-1`                               |
| `STORAGE_BUCKET`     | Bucket name                                                                  | `bermooda-media`                          |
| `STORAGE_ACCESS_KEY` | Access key ID                                                                | —                                         |
| `STORAGE_SECRET_KEY` | Secret access key                                                            | —                                         |
| `STORAGE_PUBLIC_URL` | Public base URL for serving objects                                          | `https://bermooda-media.s3.amazonaws.com` |

Requests are signed with AWS Signature V4, so the keys need permission to put and delete objects in the bucket, and on AWS `STORAGE_REGION` must be the bucket's region.

Objects must be readable by anyone at `STORAGE_PUBLIC_URL`. `putObject` asks for that with `x-amz-acl: public-read`. Buckets with ACLs turned off (the default for new AWS buckets) refuse the header; the client then stores objects without it, and a bucket policy (or the provider's public access setting) has to allow `s3:GetObject`.

## Accepted files

Uploads take **JPEG, PNG, WebP, GIF and AVIF** images. The file's content decides, not its name or the type the client sent, and the image must decode:

| Code                    | Media API | When                                                       |
| ----------------------- | --------- | ---------------------------------------------------------- |
| `FILE_REQUIRED`         | `400`     | No file, or an empty one                                   |
| `UNSUPPORTED_FILE_TYPE` | `415`     | Any other content, SVG, HEIC and PDF included              |
| `INVALID_IMAGE`         | `422`     | Damaged or cut off                                         |
| `IMAGE_TOO_LARGE`       | `422`     | More than 64 megapixels (the request body limit is 20 MiB) |

SVG is refused because it is a document that can carry scripts. Export logos as PNG or WebP. Media stored before this check, SVG included, keeps working.

What is stored:

- **No private metadata.** An original with EXIF, XMP or IPTC data (camera, author, GPS position) or a rotation flag is encoded again without them, upright and in sRGB. Other files are stored byte for byte. An animated PNG with such metadata keeps its first frame only.
- **Responsive variants** in WebP, 640 and 1280 pixels wide, for images wider than that. Variants of an animation show its first frame.
- **All or nothing.** If one object or the database row cannot be saved, the objects already stored are deleted and the upload fails.

[configuration.md](configuration.md) lists every setting of the shop. In production, the server warns at startup when only some of these are set or still have the values from `.env.example`.

## Local development

In local development, `STORAGE_*` variables are not required for routes that don't upload media. The storage client will throw a descriptive error if unconfigured code paths are hit.

To test storage locally, you can use [MinIO](https://min.io/) as a local S3-compatible service:

```
docker run -p 9000:9000 -p 9001:9001 quay.io/minio/minio server /data --console-address ":9001"
```

Set `STORAGE_ENDPOINT=http://localhost:9000`, create a bucket via the MinIO console, and use its access key (`minioadmin` / `minioadmin` by default) for `STORAGE_ACCESS_KEY` and `STORAGE_SECRET_KEY`. Let anyone read the bucket (`mc anonymous set download`): MinIO has no object ACLs.

## Failure modes

- **Missing env vars**: `putObject` / `deleteObject` throw `Error: Storage is not configured.` with `code: 'STORAGE_NOT_CONFIGURED'` (`400` from the media API).
- **Storage failure**: they throw with `code: 'STORAGE_FAILED'` (`502` from the media API) and the HTTP status of the storage provider in the message, also when the provider cannot be reached, redirects, or does not answer in time (60 s for a put, 15 s for a delete). The admin shows a general message; the details are in the log.
- **Missing object**: `deleteObject` treats 404 as success (idempotent).
- **`getObjectUrl`**: Pure URL construction — never throws, works even without configured credentials.

## Storage key convention

Uploaded media objects are stored under the key pattern:

```
media/{timestamp}-{randomSuffix}.{ext}
```

- `timestamp` — `Date.now()` at upload time
- `randomSuffix` — 32 random hex digits (`node:crypto`), so keys cannot be guessed
- `ext` — of the detected image format

A responsive variant has the same key with `-{width}w.webp` in place of the extension.

Keys are stored in `Media.storageKey` in the database so they can be used to delete the object when a media record is removed.

## API

The storage layer is split into these modules:

- `app/core/storage/client/index.server.js` — low-level S3-compatible primitives (`signature.server.js` signs the requests)
- `app/core/storage/image/index.server.js` — `processImage`: checks an image and prepares what to store
- `app/core/storage/index.server.js` — public API that re-exports the primitives and adds `uploadMedia`

### Low-level primitives (`client.server.js`)

```js
putObject(key, body, contentType); // → Promise<string> (public URL)
getObjectUrl(key); // → string
deleteObject(key); // → Promise<void>
```

`putObject` stores any content a caller gives it: plugins that store files from users must check them first. HTML, SVG and XML get `Content-Disposition: attachment`, so opening their URL downloads them instead of running them on the storage host.

### High-level API (`index.server.js`)

```js
parseUploadFileInput(file); // validate FormData file
uploadMedia(file, { variants }); // → Promise<{ url, storageKey, mimeType, width, height, variantsJson }>
uploadAndCreateMedia(file); // upload + persist Media row
createMediaRecord(uploadResult); // persist upload metadata
getMedia(mediaId); // load Media row (404 when missing)
deleteMedia(mediaId); // delete Media row + storage objects (MEDIA_IN_USE while something shows it)
deleteStoredObjects(media); // delete primary + variant objects
loadStorageStatus(); // → { configured: boolean }
isStorageConfigured(); // boolean env check
```

`uploadMedia` accepts a Web API `File` object (as received from a browser form upload):

- Checks the file (see [Accepted files](#accepted-files)) and removes private metadata
- Stores it and its responsive variants under one random key
- Returns `{ url, storageKey, mimeType, width, height, variantsJson }`

`variants: false` skips the variants, for an image that is only used in full size (the social sharing image).

`deleteMedia` refuses with `MEDIA_IN_USE` while a product uses the media or it is the shop's social sharing image.

### Client-safe helpers (`media.js`)

```js
parseMediaVariants(variantsJson);
resolveMediaUrl(media, targetWidth);
resolveCatalogMediaUrl(entity, targetWidth);
pickMediaRecord(entry);
serializeMediaRecord(media);
collectStorageKeys(media);
```

Storefront themes and SEO helpers use `resolveCatalogMediaUrl` to serve responsive variant URLs when available.
