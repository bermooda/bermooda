import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    error: fn(),
    warn: fn(),
    debug: fn(),
  },
});

await mockModule('#/libs/email/nodemailer.server.js', {
  createNodemailerEmailProvider: () => ({
    id: 'nodemailer',
    name: 'Nodemailer (SMTP)',
    send: fn(async () => ({ success: true, id: 'nm_1' })),
  }),
});

const {
  __resetEmailRegistry,
  getActiveProvider,
  getActiveProviderId,
  hasProvider,
  listProvidersWithDetails,
  registerProvider,
  resolveEmailProvider,
  sendEmail,
  setActiveProvider,
  unregisterProvider,
} = await import('#/libs/email/index.server.js');

const sampleMessage = {
  from: 'Shop <noreply@example.com>',
  to: 'buyer@example.com',
  subject: 'Hello',
  html: '<p>Hi</p>',
};

describe('email registry', () => {
  beforeEach(() => {
    __resetEmailRegistry();
  });

  it('registers the built-in Nodemailer provider by default', async () => {
    expect(getActiveProviderId()).toBe('nodemailer');
    expect(hasProvider('nodemailer')).toBe(true);
    expect(listProvidersWithDetails()).toEqual([
      { id: 'nodemailer', name: 'Nodemailer (SMTP)' },
    ]);

    const result = await sendEmail(sampleMessage);
    expect(result.success).toBe(true);
    expect(result.id).toBe('nm_1');
  });

  it('lets an email plugin take over as the active provider', async () => {
    const send = fn(async () => ({ success: true, id: '1' }));
    // Ensure builtin is registered first (as at runtime).
    expect(getActiveProviderId()).toBe('nodemailer');

    registerProvider(
      'resend',
      { id: 'resend', name: 'Resend', send },
      {
        isActive: true,
      }
    );

    expect(getActiveProviderId()).toBe('resend');
    await sendEmail(sampleMessage);
    expect(send).toHaveBeenCalledWith(sampleMessage);
  });

  it('supports explicit providerId and setActiveProvider', async () => {
    const resendSend = fn(async () => ({ success: true }));
    const sendgridSend = fn(async () => ({ success: true }));

    registerProvider('resend', {
      id: 'resend',
      name: 'Resend',
      send: resendSend,
    });
    registerProvider('sendgrid', {
      id: 'sendgrid',
      name: 'SendGrid',
      send: sendgridSend,
    });

    setActiveProvider('sendgrid');
    await sendEmail(sampleMessage);
    expect(sendgridSend).toHaveBeenCalledTimes(1);
    expect(resendSend).not.toHaveBeenCalled();

    await sendEmail(sampleMessage, { providerId: 'resend' });
    expect(resendSend).toHaveBeenCalledTimes(1);
  });

  it('unregisters providers and falls back to another active id', () => {
    expect(getActiveProviderId()).toBe('nodemailer');

    registerProvider(
      'sendgrid',
      { id: 'sendgrid', name: 'SendGrid', send: fn() },
      { isActive: true }
    );

    expect(getActiveProviderId()).toBe('sendgrid');
    unregisterProvider('sendgrid');
    expect(hasProvider('sendgrid')).toBe(false);
    expect(getActiveProviderId()).toBe('nodemailer');
    expect(() => resolveEmailProvider('sendgrid')).toThrow(/sendgrid/);
  });

  it('rejects invalid messages', async () => {
    expect(getActiveProvider().id).toBe('nodemailer');

    await expect(sendEmail(/** @type {any} */ (null))).rejects.toThrow(
      /message/
    );
    await expect(
      sendEmail(/** @type {any} */ ({ from: 'a', to: 'b', subject: 'c' }))
    ).rejects.toThrow(/html/);
  });
});
