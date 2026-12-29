import { spawnSync } from 'node:child_process';
import { Writable } from 'node:stream';
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { createLogger } from '#/utils/logger.server.js';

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
