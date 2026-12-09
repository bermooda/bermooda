import { afterEach, beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  decryptSecret,
  encryptSecret,
  ENCRYPTED_SECRET_PREFIX,
  isEncryptedSecret,
  PASSWORD_SETTING_SET,
  shouldKeepExistingPassword,
} from '#/utils/secrets.server.js';

import { match, matching } from '#/test/helpers/expect.js';

describe('secrets.server', () => {
  const previousSecret = process.env.BETTER_AUTH_SECRET;

  beforeEach(() => {
    process.env.BETTER_AUTH_SECRET = 'test-better-auth-secret-for-unit-tests';
  });

  afterEach(() => {
    if (previousSecret === undefined) {
      delete process.env.BETTER_AUTH_SECRET;
    } else {
      process.env.BETTER_AUTH_SECRET = previousSecret;
    }
  });

  it('encrypts and decrypts round-trip', () => {
    const ciphertext = encryptSecret('re_live_abc123');
    expect(isEncryptedSecret(ciphertext)).toBe(true);
    expect(ciphertext.startsWith(ENCRYPTED_SECRET_PREFIX)).toBe(true);
    expect(ciphertext).not.toContain('re_live_abc123');
    expect(decryptSecret(ciphertext)).toBe('re_live_abc123');
  });

  it('produces different ciphertext for the same plaintext (random IV)', () => {
    const a = encryptSecret('same');
    const b = encryptSecret('same');
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe('same');
    expect(decryptSecret(b)).toBe('same');
  });

  it('returns plaintext unchanged when value is not encrypted', () => {
    expect(decryptSecret('plain-api-key')).toBe('plain-api-key');
  });

  it('explains a failed decrypt after BETTER_AUTH_SECRET changes', () => {
    const ciphertext = encryptSecret('re_live_abc123');
    process.env.BETTER_AUTH_SECRET = 'rotated-secret';
    expect(() => decryptSecret(ciphertext)).toThrow(
      matching(
        match.objectContaining({
          code: 'SECRET_DECRYPT_FAILED',
          message: match.stringMatching(/BETTER_AUTH_SECRET changed/),
        })
      )
    );
  });

  it('rejects tampered ciphertext', () => {
    const [prefix, version, iv, tag, data] = encryptSecret('x').split(':');
    const flipped = data.startsWith('A')
      ? `B${data.slice(1)}`
      : `A${data.slice(1)}`;
    expect(() =>
      decryptSecret([prefix, version, iv, tag, flipped].join(':'))
    ).toThrow(
      matching(match.objectContaining({ code: 'SECRET_DECRYPT_FAILED' }))
    );
  });

  it('throws when BETTER_AUTH_SECRET is missing', () => {
    delete process.env.BETTER_AUTH_SECRET;
    expect(() => encryptSecret('x')).toThrow(/BETTER_AUTH_SECRET/);
  });

  it('shouldKeepExistingPassword treats empty and sentinel as keep', () => {
    expect(shouldKeepExistingPassword('')).toBe(true);
    expect(shouldKeepExistingPassword('   ')).toBe(true);
    expect(shouldKeepExistingPassword(PASSWORD_SETTING_SET)).toBe(true);
    expect(shouldKeepExistingPassword(null)).toBe(true);
    expect(shouldKeepExistingPassword(undefined)).toBe(true);
    expect(shouldKeepExistingPassword('new-secret')).toBe(false);
  });
});
