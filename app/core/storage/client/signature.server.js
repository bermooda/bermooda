// app/core/storage/client/signature.server.js
//
// AWS Signature Version 4 for S3 requests, sent in the `Authorization`
// header. https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html

import { createHash, createHmac } from 'node:crypto';

const ALGORITHM = 'AWS4-HMAC-SHA256';
const SERVICE = 's3';

/** @param {string | Uint8Array} data */
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/**
 * @param {string | Uint8Array} key
 * @param {string} data
 */
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/**
 * Percent-encode an object key for a URL path the way S3 canonicalizes it:
 * everything but unreserved characters and the slashes.
 *
 * @param {string} key
 * @returns {string}
 */
export function encodeObjectKey(key) {
  return encodeURIComponent(key)
    .replace(
      /[!'()*]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
    )
    .replaceAll('%2F', '/');
}

/**
 * The headers of a signed request: `headers` plus `x-amz-date`,
 * `x-amz-content-sha256` and `Authorization`. Signs the host, the content type
 * and the `x-amz-*` headers; the URL must not have a query.
 *
 * @param {{
 *   method: string,
 *   url: string,
 *   headers?: Record<string, string>,
 *   body?: string | Uint8Array,
 *   region: string,
 *   accessKey: string,
 *   secretKey: string,
 *   now?: Date,
 * }} request
 * @returns {Record<string, string>}
 */
export function signRequest({
  method,
  url,
  headers = {},
  body = '',
  region,
  accessKey,
  secretKey,
  now = new Date(),
}) {
  const { host, pathname } = new URL(url);
  const timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const date = timestamp.slice(0, 8);
  const payloadHash = sha256(body);

  const signedRequestHeaders = {
    ...headers,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': timestamp,
  };

  const canonicalHeaders = Object.entries({ ...signedRequestHeaders, host })
    .map(([name, value]) => [
      name.toLowerCase(),
      value.trim().replace(/\s+/g, ' '),
    ])
    .filter(([name]) => /^(host|content-type|x-amz-.+)$/.test(name))
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const signedHeaders = canonicalHeaders.map(([name]) => name).join(';');

  const canonicalRequest = [
    method,
    pathname,
    '',
    ...canonicalHeaders.map(([name, value]) => `${name}:${value}`),
    '',
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${date}/${region}/${SERVICE}/aws4_request`;
  const stringToSign = [
    ALGORITHM,
    timestamp,
    scope,
    sha256(canonicalRequest),
  ].join('\n');

  const signingKey = [region, SERVICE, 'aws4_request'].reduce(
    hmac,
    hmac(`AWS4${secretKey}`, date)
  );
  const signature = createHmac('sha256', signingKey)
    .update(stringToSign)
    .digest('hex');

  return {
    ...signedRequestHeaders,
    Authorization: `${ALGORITHM} Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}
