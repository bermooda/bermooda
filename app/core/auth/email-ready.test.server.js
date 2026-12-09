// app/core/auth/email-ready.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

const getActiveProviderId = fn();

await mockModule('#/libs/config/index.js', {
  default: {
    email: { fromNoReply: 'shop <noreply@example.com>' },
  },
});

await mockModule('#/libs/email/index.server.js', {
  getActiveProviderId: (...args) => getActiveProviderId(...args),
});

const { default: config } = await import('#/libs/config/index.js');
const { isAdminEmailReady } = await import('#/core/auth/email-ready.server.js');

describe('isAdminEmailReady', () => {
  beforeEach(() => {
    getActiveProviderId.mockReset();
    config.email.fromNoReply = 'shop <noreply@example.com>';
  });

  it('is false when fromNoReply is empty', () => {
    config.email.fromNoReply = '  ';
    getActiveProviderId.mockReturnValue('resend');
    expect(isAdminEmailReady()).toBe(false);
  });

  it('is false when no email provider is active', () => {
    getActiveProviderId.mockReturnValue(null);
    expect(isAdminEmailReady()).toBe(false);
  });

  it('is true when from address and provider are set', () => {
    getActiveProviderId.mockReturnValue('resend');
    expect(isAdminEmailReady()).toBe(true);
  });
});
