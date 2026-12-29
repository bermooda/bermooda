// app/libs/outbound/index.test.server.js

import dns from 'node:dns';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { after, afterEach, before, describe, it, mock } from 'node:test';

import { expect } from 'remix/assert';

import {
  isPublicAddress,
  parseOutboundUrl,
  postToPublicUrl,
} from '#/libs/outbound/index.server.js';

const OPTIONS = {
  headers: { 'X-Test': 'yes' },
  body: '{"a":"ü"}',
  timeoutMs: 1000,
  maxResponseBytes: 16,
};

/** @type {import('node:http').RequestListener} */
let respond;
/** @type {Array<{ url?: string, method?: string, headers: object, body: string }>} */
let received = [];
const server = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  const { url, method, headers } = request;
  received.push({ url, method, headers, body });
  respond(request, response);
});
/** @type {number} */
let port;

before(async () => {
  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(undefined));
  });
  port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

afterEach(() => {
  delete process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS;
  received = [];
  mock.restoreAll();
  syncBuiltinESMExports();
});

/** Makes every name resolve to these addresses. */
function resolveTo(/** @type {string[]} */ ...addresses) {
  mock.method(dns, 'lookup', (_host, _options, callback) =>
    callback(
      null,
      addresses.map((address) => ({
        address,
        family: address.includes(':') ? 6 : 4,
      }))
    )
  );
  syncBuiltinESMExports();
}

describe('isPublicAddress', () => {
  it('accepts public addresses', () => {
    for (const address of [
      '93.184.216.34',
      '172.32.0.1',
      '100.128.0.1',
      '2606:4700::1111',
      '::ffff:8.8.8.8',
      '64:ff9b::808:808',
    ]) {
      expect([address, isPublicAddress(address)]).toEqual([address, true]);
    }
  });

  it('refuses private, local, reserved and embedded private addresses', () => {
    for (const address of [
      '0.0.0.0',
      '10.1.2.3',
      '100.64.0.1',
      '127.0.0.1',
      '127.8.8.8',
      '169.254.169.254',
      '172.31.255.255',
      '192.168.1.1',
      '198.18.0.1',
      '224.0.0.1',
      '255.255.255.255',
      '::',
      '::1',
      'fc00::1',
      'fd00:ec2::254',
      'fe80::1',
      'fe80::1%eth0',
      'ff02::1',
      '2001:db8::1',
      '2002:7f00:1::',
      '::ffff:127.0.0.1',
      '::ffff:a00:1',
      '64:ff9b::a9fe:a9fe',
      'not-an-address',
    ]) {
      expect([address, isPublicAddress(address)]).toEqual([address, false]);
    }
  });
});

describe('parseOutboundUrl', () => {
  it('accepts http and https URLs of public hosts', () => {
    expect(parseOutboundUrl('https://example.com/hook?a=1').href).toBe(
      'https://example.com/hook?a=1'
    );
    expect(parseOutboundUrl('http://93.184.216.34:8080/').port).toBe('8080');
  });

  it('refuses other schemes, credentials and malformed URLs', () => {
    for (const url of [
      'ftp://example.com',
      'file:///etc/hosts',
      '/hook',
      'https://user:pass@example.com',
    ]) {
      let code;
      try {
        parseOutboundUrl(url);
      } catch (error) {
        code = error.code;
      }
      expect([url, code]).toEqual([url, 'URL_INVALID']);
    }
  });

  it('refuses local hosts in any spelling', () => {
    for (const url of [
      'http://localhost:3000',
      'http://LOCALHOST./',
      'http://api.localhost',
      'http://127.0.0.1',
      'http://127.1',
      'http://2130706433',
      'http://0x7f.0.0.1',
      'http://[::1]/',
      'http://[::ffff:127.0.0.1]/',
    ]) {
      let code;
      try {
        parseOutboundUrl(url);
      } catch (error) {
        code = error.code;
      }
      expect([url, code]).toEqual([url, 'URL_NOT_ALLOWED']);
    }
  });

  it('accepts the hosts the operator listed, and only those', () => {
    process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = 'localhost, 10.0.0.5';
    expect(parseOutboundUrl('http://localhost:3000').port).toBe('3000');
    expect(parseOutboundUrl('http://10.0.0.5/').hostname).toBe('10.0.0.5');
    expect(() => parseOutboundUrl('http://10.0.0.6/')).toThrow(
      'not a public address'
    );
  });
});

describe('postToPublicUrl', () => {
  it('does not connect to a name that resolves to a private address', async () => {
    respond = (_request, response) => response.end();
    resolveTo('127.0.0.1', '::1');

    await expect(
      postToPublicUrl(`http://hooks.example.com:${port}/`, OPTIONS)
    ).rejects.toMatchObject({ code: 'URL_NOT_ALLOWED' });
    expect(received).toHaveLength(0);
  });

  it('posts to a listed host that resolves to a private address', async () => {
    process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = 'erp.internal';
    respond = (_request, response) => response.writeHead(201).end('done');
    mock.method(dns, 'lookup', (_host, options, callback) =>
      options.all
        ? callback(null, [{ address: '127.0.0.1', family: 4 }])
        : callback(null, '127.0.0.1', 4)
    );
    syncBuiltinESMExports();

    const result = await postToPublicUrl(
      `http://erp.internal:${port}/hook?a=1`,
      OPTIONS
    );

    expect(result).toEqual({ status: 201, body: 'done' });
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      method: 'POST',
      url: '/hook?a=1',
      body: OPTIONS.body,
    });
    expect(received[0].headers).toMatchObject({
      'x-test': 'yes',
      'content-length': '10',
    });
  });

  it('does not follow redirects', async () => {
    process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = '127.0.0.1';
    respond = (_request, response) =>
      response.writeHead(307, { Location: '/other' }).end();

    const { status } = await postToPublicUrl(
      `http://127.0.0.1:${port}/`,
      OPTIONS
    );
    expect(status).toBe(307);
    expect(received).toHaveLength(1);
  });

  it('reads only the start of an endless response', async () => {
    process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = '127.0.0.1';
    let closed = () => {};
    const connectionClosed = new Promise((resolve) => {
      closed = () => resolve(undefined);
    });
    respond = (_request, response) => {
      const timer = setInterval(() => response.write('ab\0cdefgh'), 1);
      response.on('close', () => {
        clearInterval(timer);
        closed();
      });
    };

    const result = await postToPublicUrl(`http://127.0.0.1:${port}/`, OPTIONS);
    expect(result).toEqual({ status: 200, body: 'abcdefghabcdef' });
    await connectionClosed;
  });

  it('gives the status when the body stalls, and fails without one', async () => {
    process.env.WEBHOOK_ALLOWED_PRIVATE_HOSTS = '127.0.0.1';
    const options = { ...OPTIONS, timeoutMs: 100 };

    respond = (_request, response) => response.write('part');
    expect(await postToPublicUrl(`http://127.0.0.1:${port}/`, options)).toEqual(
      { status: 200, body: 'part' }
    );

    respond = () => {};
    await expect(
      postToPublicUrl(`http://127.0.0.1:${port}/`, options)
    ).rejects.toThrow('No response within 0.1 seconds');
  });
});
