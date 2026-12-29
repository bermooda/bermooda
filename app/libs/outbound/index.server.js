// app/libs/outbound/index.server.js
// HTTP POSTs to addresses that merchants enter (webhook endpoints). They may
// only reach public addresses: otherwise the shop's server could be made to
// call services on its own network that trust it.

import { lookup as dnsLookup } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';

/** Hosts that may resolve to private addresses, comma-separated. */
const ALLOWED_PRIVATE_HOSTS_ENV = 'WEBHOOK_ALLOWED_PRIVATE_HOSTS';

/** IPv4 ranges that are not public unicast (IANA special-purpose registry). */
const blockedIpv4 = new BlockList();
for (const [network, prefix] of /** @type {const} */ ([
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
])) {
  blockedIpv4.addSubnet(network, prefix, 'ipv4');
}

/** IPv6 is public only in 2000::/3, less the ranges below. */
const globalIpv6 = new BlockList();
globalIpv6.addSubnet('2000::', 3, 'ipv6');
const blockedIpv6 = new BlockList();
for (const [network, prefix] of /** @type {const} */ ([
  ['2001::', 23], // protocol assignments, Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4: carries an IPv4 address
  ['3fff::', 20], // documentation
])) {
  blockedIpv6.addSubnet(network, prefix, 'ipv6');
}

/**
 * The IPv4 address an IPv6 address stands for: IPv4-mapped (`::ffff:0:0/96`)
 * or NAT64 (`64:ff9b::/96`, what DNS64 gives IPv6-only hosts).
 *
 * @param {string} address
 * @returns {string | null}
 */
function embeddedIpv4(address) {
  // The URL parser writes every spelling the same way, in hex groups.
  const { hostname } = new URL(`http://[${address}]`);
  const match =
    /^\[(?:::ffff|64:ff9b:):(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})\]$/.exec(
      hostname
    );
  if (!match) return null;
  const high = parseInt(match[1] ?? '0', 16);
  const low = parseInt(match[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

/**
 * Whether an IP address is on the public internet, not loopback, private,
 * link-local (cloud metadata services), reserved or multicast.
 *
 * @param {string} address
 * @returns {boolean}
 */
export function isPublicAddress(address) {
  const ip = address.split('%')[0];
  switch (isIP(ip)) {
    case 4:
      return !blockedIpv4.check(ip, 'ipv4');
    case 6: {
      const ipv4 = embeddedIpv4(ip);
      if (ipv4) return isPublicAddress(ipv4);
      return globalIpv6.check(ip, 'ipv6') && !blockedIpv6.check(ip, 'ipv6');
    }
    default:
      return false;
  }
}

/**
 * The URL's host without IPv6 brackets or a trailing dot.
 *
 * @param {URL} url
 */
function hostOf(url) {
  return url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
}

/**
 * Whether the operator listed the host in `WEBHOOK_ALLOWED_PRIVATE_HOSTS`.
 *
 * @param {string} host
 */
function isAllowedPrivateHost(host) {
  return (process.env[ALLOWED_PRIVATE_HOSTS_ENV] ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .includes(host);
}

/** @param {string} host */
function addressNotAllowed(host) {
  return Object.assign(
    new Error(
      `${host} is not a public address. To allow it, add it to ${ALLOWED_PRIVATE_HOSTS_ENV}.`
    ),
    { code: 'URL_NOT_ALLOWED' }
  );
}

/**
 * Parses a URL to post to and refuses what is wrong without a DNS lookup:
 * other schemes, credentials, `localhost` and non-public IP addresses. Names
 * are checked when connecting (`postToPublicUrl`), since DNS can change.
 *
 * @param {string} value
 * @returns {URL}
 * @throws {Error} code `URL_INVALID` or `URL_NOT_ALLOWED`
 */
export function parseOutboundUrl(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw Object.assign(new Error('url must be an http or https URL'), {
      code: 'URL_INVALID',
    });
  }
  if (url.username || url.password) {
    throw Object.assign(
      new Error('url must not contain a user name or password'),
      { code: 'URL_INVALID' }
    );
  }

  const host = hostOf(url);
  const isLocalName = host === 'localhost' || host.endsWith('.localhost');
  if (
    (isLocalName || (isIP(host) && !isPublicAddress(host))) &&
    !isAllowedPrivateHost(host)
  ) {
    throw addressNotAllowed(host);
  }
  return url;
}

/**
 * `dns.lookup` that only gives public addresses. The socket connects to the
 * addresses it returns, so a name cannot pass a check and then resolve to
 * something else.
 *
 * @type {import('node:net').LookupFunction}
 */
function publicLookup(hostname, options, callback) {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    const allowed = addresses.filter(({ address }) => isPublicAddress(address));
    if (allowed.length === 0) {
      return callback(addressNotAllowed(hostname), '', 0);
    }
    if (options.all) return callback(null, allowed);
    callback(null, allowed[0].address, allowed[0].family);
  });
}

/**
 * The start of a response body, up to `maxBytes`, as text without NUL
 * characters (Postgres cannot store them). A body that breaks off or runs
 * into the timeout gives what arrived: the status has decided the outcome.
 *
 * @param {http.IncomingMessage} response
 * @param {number} maxBytes
 * @returns {Promise<string>}
 */
async function readStart(response, maxBytes) {
  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of response) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) break;
    }
  } catch {
    // Keep what arrived.
  }
  response.destroy();
  return Buffer.concat(chunks)
    .subarray(0, maxBytes)
    .toString('utf8')
    .replaceAll('\0', '');
}

/**
 * POSTs to a URL a merchant entered. Connects to public addresses only (or
 * hosts in `WEBHOOK_ALLOWED_PRIVATE_HOSTS`), does not follow redirects, and
 * reads no more than `maxResponseBytes` of the response.
 *
 * @param {string} value
 * @param {{
 *   headers: Record<string, string>,
 *   body: string,
 *   timeoutMs: number,
 *   maxResponseBytes: number,
 * }} options
 * @returns {Promise<{ status: number, body: string }>}
 */
export async function postToPublicUrl(
  value,
  { headers, body, timeoutMs, maxResponseBytes }
) {
  const url = parseOutboundUrl(value);
  const { request } = url.protocol === 'https:' ? https : http;

  /** @type {http.IncomingMessage} */
  const response = await new Promise((resolve, reject) => {
    const outgoing = request(
      url,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Length': Buffer.byteLength(body) },
        signal: AbortSignal.timeout(timeoutMs),
        // A listed host uses Node's defaults. Others get a connection of
        // their own, so none that skipped the lookup is reused.
        ...(isAllowedPrivateHost(hostOf(url))
          ? {}
          : { agent: false, lookup: publicLookup }),
      },
      resolve
    );
    outgoing.on('error', (error) => {
      reject(
        error.name === 'AbortError'
          ? new Error(`No response within ${timeoutMs / 1000} seconds`)
          : error
      );
    });
    outgoing.end(body);
  });

  return {
    status: response.statusCode ?? 0,
    body: await readStart(response, maxResponseBytes),
  };
}
