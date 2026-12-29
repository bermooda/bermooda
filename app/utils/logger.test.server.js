import { spawnSync } from 'node:child_process';
import { Writable } from 'node:stream';
import { afterEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { createLogger } from '#/utils/logger.server.js';

import { stubEnv, unstubAllEnvs } from '#/test/helpers/mock.js';

function captureLogger() {
  /** @type {string[]} */
  const lines = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      lines.push(chunk.toString());
      callback();
    },
  });
  const logger = createLogger(stream);
  return { logger, read: () => JSON.parse(lines.at(-1) ?? '{}') };
}

describe('createLogger', () => {
  afterEach(unstubAllEnvs);

  it('redacts the names the app and its providers give credentials', () => {
    const { logger, read } = captureLogger();
    const credentials = Object.fromEntries(
      [
        'accessToken',
        'refreshToken',
        'cartToken',
        'clientSecret',
        'secretKey',
        'newPassword',
        'rawKey',
        'pass',
        'x-setup-token',
        'x-health-token',
      ].map((name) => [name, 'leak'])
    );
    logger.info({ ...credentials, nested: credentials }, 'credentials');
    expect(JSON.stringify(read()).includes('leak')).toBe(false);
  });

  it('uses the default level when LOG_LEVEL is unknown', () => {
    stubEnv('LOG_LEVEL', 'verbose');
    expect(captureLogger().logger.level).toBe('info');
    stubEnv('LOG_LEVEL', 'silent');
    expect(captureLogger().logger.level).toBe('silent');
    stubEnv('LOG_LEVEL', 'error');
    expect(captureLogger().logger.level).toBe('error');
  });

  it('redacts credential-shaped keys at the top level and one level down', () => {
    const { logger, read } = captureLogger();

    logger.info(
      {
        orderId: 'ord_1',
        token: 'cart-token',
        headers: {
          'authorization': 'Bearer berm_live',
          'cookie': 'a=1',
          'set-cookie': 'b=2',
        },
        body: { email: 'a@example.com', password: 'hunter2' },
      },
      'request'
    );

    const entry = read();
    expect(entry.orderId).toBe('ord_1');
    expect(entry.token).toBe('[REDACTED]');
    expect(entry.headers).toEqual({
      'authorization': '[REDACTED]',
      'cookie': '[REDACTED]',
      'set-cookie': '[REDACTED]',
    });
    expect(entry.body).toEqual({
      email: 'a@example.com',
      password: '[REDACTED]',
    });
  });

  it('leaves log objects without credentials untouched', () => {
    const { logger, read } = captureLogger();
    logger.warn({ pluginId: 'resend', attempt: 2 }, 'retry');
    expect(read()).toMatchObject({ pluginId: 'resend', attempt: 2 });
  });

  it('keeps stdout, the channel to the test runner, free in test processes', () => {
    const { stdout, stderr } = spawnSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        "const { default: logger } = await import('#/utils/logger.server.js'); logger.info('hello');",
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          NODE_ENV: 'test',
          NODE_TEST_CONTEXT: 'child',
          LOG_LEVEL: 'info',
        },
      }
    );

    expect(stdout).toBe('');
    expect(stderr).toContain('hello');
  });
});
