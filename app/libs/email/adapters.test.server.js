import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import {
  clearAllMocks,
  fn,
  mockModule,
  stubGlobal,
  unstubAllGlobals,
} from '#/test/helpers/mock.js';

await mockModule(
  'resend',
  (() => {
    class ResendMock {
      /** @param {string} apiKey */
      constructor(apiKey) {
        this.apiKey = apiKey;
        this.emails = {
          send: fn(async () => ({ data: { id: 're_abc' }, error: null })),
        };
      }
    }

    return { Resend: ResendMock };
  })()
);

await mockModule(
  '@aws-sdk/client-ses',
  (() => {
    class SendEmailCommand {
      /** @param {unknown} input */
      constructor(input) {
        this.input = input;
      }
    }

    class SESClient {
      /** @param {unknown} config */
      constructor(config) {
        this.config = config;
        this.send = fn(async () => ({ MessageId: 'ses_abc' }));
      }
    }

    return { SESClient, SendEmailCommand };
  })()
);

const getPluginSettingSecret = fn();
const getPluginSettingValue = fn();

await mockModule('#/core/plugins/settings.server.js', {
  getPluginSettingSecret,
  getPluginSettingValue,
});

const { createResendEmailProvider } =
  await import('#/test/fixtures/email-providers/resend.server.js');
const { createSendGridEmailProvider } =
  await import('#/test/fixtures/email-providers/sendgrid.server.js');
const { createSesEmailProvider } =
  await import('#/test/fixtures/email-providers/ses.server.js');

const sampleMessage = {
  from: 'Shop <noreply@example.com>',
  to: 'buyer@example.com',
  subject: 'Hello',
  html: '<p>Hi</p>',
  text: 'Hi',
};

describe('email provider adapters', () => {
  beforeEach(() => {
    clearAllMocks();
    getPluginSettingSecret.mockResolvedValue(null);
    getPluginSettingValue.mockResolvedValue(null);
    unstubAllGlobals();
  });

  it('sends via Resend when API key is set', async () => {
    getPluginSettingSecret.mockResolvedValue('re_test');
    const provider = createResendEmailProvider();
    const result = await provider.send(sampleMessage);

    expect(result.success).toBe(true);
    expect(result.id).toBe('re_abc');
    expect(getPluginSettingSecret).toHaveBeenCalledWith(
      '@bermooda/plugin-resend',
      'apiKey'
    );
  });

  it('throws when Resend is not configured', async () => {
    const provider = createResendEmailProvider();
    await expect(provider.send(sampleMessage)).rejects.toThrow(
      /Admin → Plugins → Resend/
    );
  });

  it('sends via SendGrid HTTP API', async () => {
    getPluginSettingSecret.mockResolvedValue('sg_test');
    const fetchMock = fn(async () => ({
      ok: true,
      status: 202,
      headers: { get: () => 'sg_msg_1' },
      text: async () => '',
    }));
    stubGlobal('fetch', fetchMock);

    const provider = createSendGridEmailProvider();
    const result = await provider.send(sampleMessage);

    expect(result.success).toBe(true);
    expect(result.id).toBe('sg_msg_1');
    expectCalledWith(
      fetchMock,
      'https://api.sendgrid.com/v3/mail/send',
      match.objectContaining({
        method: 'POST',
        headers: match.objectContaining({
          Authorization: 'Bearer sg_test',
        }),
      })
    );
  });

  it('throws when SendGrid is not configured', async () => {
    const provider = createSendGridEmailProvider();
    await expect(provider.send(sampleMessage)).rejects.toThrow(
      /Admin → Plugins → SendGrid/
    );
  });

  it('sends via Amazon SES', async () => {
    getPluginSettingValue.mockResolvedValue('eu-west-1');
    getPluginSettingSecret.mockImplementation(async (_id, key) => {
      if (key === 'accessKeyId') return 'AKIA';
      if (key === 'secretAccessKey') return 'secret';
      return null;
    });

    const provider = createSesEmailProvider();
    const result = await provider.send(sampleMessage);

    expect(result.success).toBe(true);
    expect(result.id).toBe('ses_abc');
  });

  it('throws when SES credentials are missing', async () => {
    const provider = createSesEmailProvider();
    await expect(provider.send(sampleMessage)).rejects.toThrow(
      /Admin → Plugins → Amazon SES/
    );
  });
});
