// Client address and public origin for a request. Proxy headers are trusted
// only as far as TRUST_PROXY says, since anyone can send them.

const DEFAULT_TRUSTED_PROXIES = 1;
const MAX_CLIENT_IP_LENGTH = 64;

/** @type {WeakMap<Request, string>} */
const socketAddresses = new WeakMap();

/**
 * Records the address of the socket a request came in on. server.js calls it
 * for every request with the address `createRequestListener` passes.
 *
 * @param {Request} request
 * @param {string} address
 */
export function setSocketAddress(request, address) {
  socketAddresses.set(request, address);
}

/**
 * Address of the socket a request came in on: the client itself, or the
 * nearest proxy. Null for requests that did not come from the server (tests).
 *
 * @param {Request} request
 * @returns {string | null}
 */
export function getSocketAddress(request) {
  return socketAddresses.get(request) ?? null;
}

/**
 * Number of reverse proxies in front of the app (`TRUST_PROXY`). Defaults to
 * 1, the usual TLS-terminating proxy or load balancer. Invalid values fall
 * back to the default.
 *
 * @param {string | undefined} [raw]
 * @returns {number}
 */
export function parseTrustedProxies(raw = process.env.TRUST_PROXY) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_TRUSTED_PROXIES;
  const count = Number(raw);
  return Number.isInteger(count) && count >= 0
    ? count
    : DEFAULT_TRUSTED_PROXIES;
}

/**
 * Client IP: the socket address, or what the trusted proxies say it is. Null
 * when neither is known.
 *
 * Each proxy appends the address it received the request from to
 * `X-Forwarded-For`, so with N trusted proxies the N-th entry from the right is
 * the client. Entries further left are whatever the client sent. With no
 * trusted proxies (`TRUST_PROXY=0`) the socket address is the client.
 *
 * @param {Request} request
 * @param {number} [trustedProxies]
 * @returns {string | null}
 */
export function getClientIp(request, trustedProxies = parseTrustedProxies()) {
  const socket = getSocketAddress(request);
  let ip = socket;
  if (trustedProxies > 0) {
    const hops = (request.headers.get('x-forwarded-for') ?? '')
      .split(',')
      .map((hop) => hop.trim())
      .filter(Boolean);
    ip = hops.length
      ? hops[Math.max(0, hops.length - trustedProxies)]
      : request.headers.get('x-real-ip')?.trim() || socket;
  }

  return ip ? ip.slice(0, MAX_CLIENT_IP_LENGTH) : null;
}

/**
 * Origin for absolute links (canonical, hreflang, sitemap, JSON-LD): the
 * request's `Host`, which is also what sales-channel resolution matches, with
 * the scheme of `baseUrl`. `X-Forwarded-Host` / `X-Forwarded-Proto` are
 * ignored: shared caches don't key on them, so a forged value would be served
 * to everyone from cache.
 *
 * @param {Request} request
 * @param {string} baseUrl
 * @returns {string}
 */
export function getRequestOrigin(request, baseUrl) {
  const { protocol } = new URL(baseUrl);
  const { host } = new URL(request.url);
  return `${protocol}//${host}`;
}
