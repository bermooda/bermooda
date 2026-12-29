import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

const LOADER = ['--import', './scripts/node-loader/register.mjs'];
const CHECK_ONLY = [
  '--input-type=module',
  '-e',
  "await import('#/libs/config/check.server.js')",
];

/** Runs node with only these settings, as a new process. */
function run(args, env) {
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [...LOADER, ...args],
    { encoding: 'utf8', env: { PATH: process.env.PATH, ...env } }
  );
  const logs = stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return { status, stderr, logs };
}

describe('startup check', () => {
  it('stops server.js in production with every problem, before anything else', () => {
    const { status, stderr, logs } = run(['server.js'], {
      NODE_ENV: 'production',
      BETTER_AUTH_SECRET: 'your-secret-key',
      TRUST_PROXY: 'nginx',
    });

    expect(status).toBe(1);
    expect(stderr).toBe('');
    const errors = logs.filter(({ level }) => level === 'error');
    for (const name of [
      'BETTER_AUTH_SECRET',
      'DATABASE_URL',
      'STRIPE_SECRET_KEY',
      'bermooda did not start',
    ]) {
      expect(errors.some(({ msg }) => msg.startsWith(name))).toBe(true);
    }
    expect(
      logs.some(
        ({ level, msg }) => level === 'warn' && msg.startsWith('TRUST_PROXY')
      )
    ).toBe(true);
    expect(JSON.stringify(logs).includes('your-secret-key')).toBe(false);
  });

  it('only warns when NODE_ENV is not production', () => {
    const { status, logs } = run(CHECK_ONLY, {});

    expect(status).toBe(0);
    expect(logs[0].msg.startsWith('NODE_ENV')).toBe(true);
    expect(logs.length).toBeGreaterThan(3);
    // 40 is pino's `warn`.
    expect(logs.every(({ level }) => level === 40)).toBe(true);
  });

  for (const NODE_ENV of ['development', 'test']) {
    it(`says nothing in ${NODE_ENV}`, () => {
      const { status, logs } = run(CHECK_ONLY, { NODE_ENV });
      expect(status).toBe(0);
      expect(logs).toEqual([]);
    });
  }
});
