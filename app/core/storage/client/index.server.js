// app/core/storage/client/index.server.js
//
// Minimal S3-compatible storage client using the Fetch API: path-style URLs,
// requests signed with AWS Signature V4.

import {
  encodeObjectKey,
  signRequest,
} from '#/core/storage/client/signature.server.js';

const ENDPOINT = process.env.STORAGE_ENDPOINT?.replace(/\/+$/, '');
const REGION = process.env.STORAGE_REGION || 'auto';
const BUCKET = process.env.STORAGE_BUCKET;
const ACCESS_KEY = process.env.STORAGE_ACCESS_KEY;
const SECRET_KEY = process.env.STORAGE_SECRET_KEY;
const PUBLIC_URL = process.env.STORAGE_PUBLIC_URL;

/** Uploads are at most the 20 MiB the router lets through. */
const PUT_TIMEOUT_MS = 60_000;
const DELETE_TIMEOUT_MS = 15_000;

/**
 * Types a browser runs as a document of the storage host when someone opens
 * the object's URL. They are stored to be downloaded instead; `<img>` and
 * other embeds ignore the header.
 */
const ACTIVE_CONTENT =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|(text|application)\/xml)\s*(;|$)/i;

/** The bucket refused the ACL header once: it has ACLs turned off. */
let aclUnsupported = false;

export function isStorageConfigured() {
  return Boolean(ENDPOINT && BUCKET && ACCESS_KEY && SECRET_KEY);
}

function assertConfigured() {
  if (isStorageConfigured()) return;
  throw Object.assign(
    new Error(
      'Storage is not configured. Set STORAGE_* environment variables.'
    ),
    { code: 'STORAGE_NOT_CONFIGURED' }
  );
}

/**
 * @param {string} message
 * @param {unknown} [cause]
 */
function storageError(message, cause) {
  return Object.assign(new Error(message, { cause }), {
    code: 'STORAGE_FAILED',
    status: 502,
  });
}

/** @param {Response} response */
const statusLine = (response) =>
  `${response.status} ${response.statusText ?? ''}`.trim();

/**
 * Send a signed request for an object.
 *
 * @param {'PUT' | 'DELETE'} method
 * @param {string} key
 * @param {{ headers?: Record<string, string>, body?: string | Uint8Array, timeout: number }} options
 * @returns {Promise<Response>}
 */
async function send(method, key, { headers, body, timeout }) {
  const url = `${ENDPOINT}/${BUCKET}/${encodeObjectKey(key)}`;
  try {
    return await fetch(url, {
      method,
      headers: signRequest({
        method,
        url,
        headers,
        body,
        region: REGION,
        accessKey: /** @type {string} */ (ACCESS_KEY),
        secretKey: /** @type {string} */ (SECRET_KEY),
      }),
      body,
      // A signature is for one host: a redirect cannot be followed.
      redirect: 'manual',
      signal: AbortSignal.timeout(timeout),
    });
  } catch (err) {
    const reason =
      /** @type {Error} */ (err)?.name === 'TimeoutError'
        ? `no answer within ${timeout / 1000} s`
        : 'could not reach the storage endpoint';
    throw storageError(`Storage ${method} failed: ${reason}`, err);
  }
}

/**
 * Store an object that anyone can read.
 *
 * @param {string} key
 * @param {BodyInit} body
 * @param {string} contentType
 * @param {{ cacheControl?: string }} [options]
 * @returns {Promise<string>} its public URL
 */
export async function putObject(key, body, contentType, options = {}) {
  assertConfigured();
  /** @type {Record<string, string>} */
  const headers = { 'Content-Type': contentType };
  if (ACTIVE_CONTENT.test(contentType)) {
    headers['Content-Disposition'] = 'attachment';
  }
  if (options.cacheControl) {
    headers['Cache-Control'] = options.cacheControl;
  }

  // The signature covers the bytes.
  const bytes =
    typeof body === 'string' || body instanceof Uint8Array
      ? body
      : new Uint8Array(await new Response(body).arrayBuffer());
  const put = (/** @type {Record<string, string>} */ extra) =>
    send('PUT', key, {
      headers: { ...headers, ...extra },
      body: bytes,
      timeout: PUT_TIMEOUT_MS,
    });

  let response = await put(
    aclUnsupported ? {} : { 'x-amz-acl': 'public-read' }
  );
  if (!response.ok && !aclUnsupported) {
    // Buckets with ACLs turned off (the default on AWS) refuse the header;
    // a bucket policy makes their objects public.
    const reason = (await response.text?.().catch(() => '')) ?? '';
    if (/AccessControlListNotSupported|NotImplemented/.test(reason)) {
      response = await put({});
      aclUnsupported = response.ok;
    }
  }
  if (!response.ok) {
    throw storageError(`Storage PUT failed: ${statusLine(response)}`);
  }
  return getObjectUrl(key);
}

export function getObjectUrl(key) {
  const base = PUBLIC_URL ?? `${ENDPOINT}/${BUCKET}`;
  return `${base}/${key}`;
}

/**
 * Delete an object; one that is already gone is fine.
 *
 * @param {string} key
 * @returns {Promise<void>}
 */
export async function deleteObject(key) {
  assertConfigured();
  const response = await send('DELETE', key, { timeout: DELETE_TIMEOUT_MS });
  if (!response.ok && response.status !== 404) {
    throw storageError(`Storage DELETE failed: ${statusLine(response)}`);
  }
}
