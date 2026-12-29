import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { redactPath } from '#/utils/redact-path/index.server.js';

describe('redactPath', () => {
  for (const [path, expected] of [
    [
      '/admin/reset-password?token=abc',
      '/admin/reset-password?token=[REDACTED]',
    ],
    [
      '/account/auth/reset-password/abc?callbackURL=%2Fx',
      '/account/auth/reset-password/[REDACTED]?callbackURL=%2Fx',
    ],
    ['/thank-you/ORD-1?key=abc&x=1', '/thank-you/ORD-1?key=[REDACTED]&x=1'],
    [
      '/thank-you/ORD-1?payment_intent=pi_1&payment_intent_client_secret=pi_1_s',
      '/thank-you/ORD-1?payment_intent=pi_1&payment_intent_client_secret=[REDACTED]',
    ],
    ['/api/v1/cart/abc/lines/l1', '/api/v1/cart/[REDACTED]/lines/l1'],
    [
      'GET /admin/auth/callback/google?state=s&code=c 302 - - 4 ms',
      'GET /admin/auth/callback/google?state=[REDACTED]&code=[REDACTED] 302 - - 4 ms',
    ],
    ['/admin/orders?q=shirt&page=3', '/admin/orders?q=shirt&page=3'],
    ['/api/v1/cart', '/api/v1/cart'],
    ['/admin/reset-password', '/admin/reset-password'],
  ]) {
    it(`logs ${path} without its secrets`, () => {
      expect(redactPath(path)).toBe(expected);
    });
  }
});
