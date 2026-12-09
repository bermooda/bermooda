import { afterEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  getClientIp,
  getRequestOrigin,
  getSocketAddress,
  parseTrustedProxies,
  setSocketAddress,
} from '#/utils/request/index.server.js';

import { stubEnv, unstubAllEnvs } from '#/test/helpers/mock.js';

/**
 * @param {Record<string, string>} headers
 * @param {string} [url]
 */
function req(headers, url = 'http://shop.example/') {
  return new Request(url, { headers });
}

afterEach(() => {
  unstubAllEnvs();
});

describe('parseTrustedProxies', () => {
  for (const [raw, expected] of [
    [undefined, 1],
    ['', 1],
    ['0', 0],
    ['2', 2],
    ['-1', 1],
    ['1.5', 1],
    ['true', 1],
  ]) {
    it(`parses ${JSON.stringify(raw)} as ${expected}`, () => {
      expect(parseTrustedProxies(raw)).toBe(expected);
    });
  }

  it('reads TRUST_PROXY by default', () => {
    stubEnv('TRUST_PROXY', '3');
    expect(parseTrustedProxies()).toBe(3);
  });
});

describe('getClientIp', () => {
  it('takes the address added by the single trusted proxy (rightmost)', () => {
    const request = req({ 'X-Forwarded-For': '6.6.6.6, 203.0.113.7' });
    expect(getClientIp(request, 1)).toBe('203.0.113.7');
  });

  it('ignores client-supplied entries left of the trusted hops', () => {
    const spoofed = req({
      'X-Forwarded-For': '1.1.1.1, 2.2.2.2, 203.0.113.7, 10.0.0.2',
    });
    expect(getClientIp(spoofed, 2)).toBe('203.0.113.7');
  });

  it('uses the leftmost entry when there are fewer hops than proxies', () => {
    expect(getClientIp(req({ 'X-Forwarded-For': '203.0.113.7' }), 3)).toBe(
      '203.0.113.7'
    );
  });

  it('falls back to X-Real-IP without X-Forwarded-For', () => {
    expect(getClientIp(req({ 'X-Real-IP': ' 198.51.100.4 ' }), 1)).toBe(
      '198.51.100.4'
    );
  });

  it('trusts no header when TRUST_PROXY=0', () => {
    const request = req({
      'X-Forwarded-For': '203.0.113.7',
      'X-Real-IP': '198.51.100.4',
    });
    expect(getClientIp(request, 0)).toBeNull();
  });

  it('uses the socket address when TRUST_PROXY=0', () => {
    const request = req({ 'X-Forwarded-For': '203.0.113.7' });
    setSocketAddress(request, '192.0.2.10');
    expect(getClientIp(request, 0)).toBe('192.0.2.10');
  });

  it('prefers the trusted proxy headers to the socket (the proxy) address', () => {
    const forwarded = req({ 'X-Forwarded-For': '6.6.6.6, 203.0.113.7' });
    setSocketAddress(forwarded, '10.0.0.2');
    expect(getClientIp(forwarded, 1)).toBe('203.0.113.7');

    const real = req({ 'X-Real-IP': '198.51.100.4' });
    setSocketAddress(real, '10.0.0.2');
    expect(getClientIp(real, 1)).toBe('198.51.100.4');
  });

  it('uses the socket address when no proxy header came', () => {
    const request = req({});
    setSocketAddress(request, '192.0.2.10');
    expect(getClientIp(request, 1)).toBe('192.0.2.10');
  });

  it('returns null without proxy headers or a socket address', () => {
    expect(getClientIp(req({}), 1)).toBeNull();
  });

  it('caps oversized values so they cannot bloat rate-limit keys', () => {
    const ip = getClientIp(req({ 'X-Forwarded-For': 'a'.repeat(5000) }), 1);
    expect(ip).toHaveLength(64);
  });
});

describe('getSocketAddress', () => {
  it('returns the address recorded for the request, else null', () => {
    const request = req({});
    expect(getSocketAddress(request)).toBeNull();

    setSocketAddress(request, '::1');

    expect(getSocketAddress(request)).toBe('::1');
    expect(getSocketAddress(req({}))).toBeNull();
  });
});

describe('getRequestOrigin', () => {
  it('combines the request host with the baseUrl scheme', () => {
    expect(
      getRequestOrigin(req({}, 'http://shop.example.de:8080/x'), 'https://a.b')
    ).toBe('https://shop.example.de:8080');
  });

  it('ignores X-Forwarded-Host and X-Forwarded-Proto', () => {
    const request = req({
      'X-Forwarded-Host': 'evil.example',
      'X-Forwarded-Proto': 'http',
    });
    expect(getRequestOrigin(request, 'https://shop.example')).toBe(
      'https://shop.example'
    );
  });
});
