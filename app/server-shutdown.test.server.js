// app/server-shutdown.test.server.js
// server.js as a real process: what SIGTERM does to a request being answered.

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { expect } from 'remix/assert';

import { db } from '#/test/helpers/db.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * @param {string} what
 * @param {() => unknown} check - polled until it is truthy, for a minute
 */
async function waitFor(what, check) {
  const deadline = Date.now() + 60_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${what}`);
    await sleep(50);
  }
}

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = /** @type {import('node:net').AddressInfo} */ (
    probe.address()
  );
  probe.close();
  await once(probe, 'close');
  return port;
}

describe('server.js on SIGTERM', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bermooda-server-'));
  /** @type {import('node:child_process').ChildProcess} */
  let server;
  let port;
  let output = '';

  before(async () => {
    port = await freePort();
    server = spawn(
      process.execPath,
      ['--import', './scripts/node-loader/register.mjs', 'server.js'],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          NODE_ENV: 'test',
          NODE_OPTIONS: '',
          HOST: '127.0.0.1',
          PORT: String(port),
          QUEUE_DATABASE_PATH: path.join(dir, 'queue.db'),
          ERROR_ALERTS_ENABLED: 'false',
          // The payment modules create their SDK clients on import.
          STRIPE_SECRET_KEY: 'sk_test_shutdown',
        },
      }
    );
    for (const stream of [server.stdout, server.stderr]) {
      stream?.on('data', (chunk) => {
        output += chunk;
      });
    }
    await waitFor('server start', () => {
      if (server.exitCode !== null) throw new Error(output);
      return output.includes('bermooda listening');
    });
  });

  after(() => {
    server?.kill('SIGKILL');
    rmSync(dir, { recursive: true, force: true });
  });

  it('has started the scheduler', async () => {
    await waitFor(
      'a claimed job',
      async () => (await db.query.jobSchedule.findMany()).length > 0
    );
  });

  it('answers the request in flight, then exits', async () => {
    // A POST whose body arrives in two parts, with the signal in between.
    const body = JSON.stringify({ 'csp-report': { 'blocked-uri': 'inline' } });
    const socket = connect(port, '127.0.0.1');
    let response = '';
    socket.on('data', (chunk) => {
      response += chunk;
    });
    socket.write(
      [
        'POST /csp-reports HTTP/1.1',
        `Host: 127.0.0.1:${port}`,
        'Content-Type: application/csp-report',
        `Content-Length: ${body.length}`,
        'Connection: close',
        '',
        body.slice(0, 5),
      ].join('\r\n')
    );
    await sleep(300);

    const exited = once(server, 'exit');
    server.kill('SIGTERM');
    await sleep(500);
    expect(server.exitCode).toBe(null);

    const closed = once(socket, 'close');
    socket.write(body.slice(5));
    await closed;
    expect(response).toMatch(/^HTTP\/1\.1 \d{3} /);

    const [code] = await exited;
    expect(code).toBe(0);
    expect(output).toContain('SIGTERM received, closing the server (1 ');
  });
});
