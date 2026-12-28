// app/core/storage/client/signature.test.server.js

import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  encodeObjectKey,
  signRequest,
} from '#/core/storage/client/signature.server.js';

describe('signRequest', () => {
  // Based on the "PUT Object" example of the Signature V4 documentation for S3
  // (its example keys); the signature was computed with @smithy/signature-v4.
  it('matches the reference implementation', () => {
    const headers = signRequest({
      method: 'PUT',
      url: 'https://s3.amazonaws.com/examplebucket/test%24file.text',
      headers: {
        'Content-Type': 'text/plain',
        'Cache-Control': 'public, max-age=60',
        'x-amz-storage-class': 'REDUCED_REDUNDANCY',
      },
      body: 'Welcome to Amazon S3.',
      region: 'us-east-1',
      accessKey: 'AKIAIOSFODNN7EXAMPLE',
      secretKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      now: new Date('2013-05-24T00:00:00Z'),
    });

    expect(headers['x-amz-date']).toBe('20130524T000000Z');
    expect(headers['x-amz-content-sha256']).toBe(
      '44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072'
    );
    expect(headers['Cache-Control']).toBe('public, max-age=60');
    expect(headers.Authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, ' +
        'SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class, ' +
        'Signature=609cc8fe7c8cc2642f1d520db32f17272bfe7e20f52f352d02309fd08fe3b5f7'
    );
  });
});

describe('encodeObjectKey', () => {
  it('encodes everything but unreserved characters and slashes', () => {
    expect(encodeObjectKey("media/a b+c'(é).jpg")).toBe(
      'media/a%20b%2Bc%27%28%C3%A9%29.jpg'
    );
  });
});
