// app/libs/content-security-policy.server.js
// Helpers for the Content Security Policy: private caching of the HTML that
// carries a nonce, and reading the violation reports browsers send.

/** Longest string kept from a report field (browsers cut samples at 40). */
const MAX_FIELD_LENGTH = 300;

/** Most reports read from one request; the rest are counted, not kept. */
export const MAX_REPORTS_PER_REQUEST = 20;

/**
 * Whether `response` is an HTML page (`text/html`, any parameters).
 *
 * @param {Response} response
 */
export function isHtmlResponse(response) {
  const type = response.headers.get('Content-Type') ?? '';
  return type.split(';', 1)[0].trim().toLowerCase() === 'text/html';
}

/**
 * `response` with a `Cache-Control` that keeps it out of shared caches (CDNs,
 * proxies): its HTML carries a per-request CSP nonce, which a cached copy
 * would hand to every visitor. `private` is added, `public`, `s-maxage` and
 * `proxy-revalidate` are dropped; a response that is already `private` or
 * `no-store` is returned as it is. Browsers may still cache the page.
 *
 * @param {Response} response
 * @returns {Response}
 */
export function withPrivateCaching(response) {
  const directives = (response.headers.get('Cache-Control') ?? '')
    .split(',')
    .map((directive) => directive.trim())
    .filter(Boolean);
  const name = (/** @type {string} */ directive) =>
    directive.split('=', 1)[0].toLowerCase();
  if (directives.some((d) => name(d) === 'private' || name(d) === 'no-store')) {
    return response;
  }

  const shared = new Set(['public', 's-maxage', 'proxy-revalidate']);
  const value = [
    'private',
    ...directives.filter((d) => !shared.has(name(d))),
  ].join(', ');

  try {
    response.headers.set('Cache-Control', value);
    return response;
  } catch {
    // Immutable headers (`Response.redirect()`, `fetch()`): copy.
    const copy = new Response(response.body, response);
    copy.headers.set('Cache-Control', value);
    return copy;
  }
}

/**
 * @typedef {object} CspViolation
 * @property {string} [documentURL] page the violation happened on, without
 *   query or fragment
 * @property {string} [blockedURL] what was blocked: a URL (without query or
 *   fragment), or `inline`, `eval`, …
 * @property {string} [effectiveDirective] e.g. `script-src-elem`
 * @property {string} [disposition] `report` (report-only) or `enforce`
 * @property {string} [sourceFile] script that caused it, without query
 * @property {number} [lineNumber]
 * @property {number} [columnNumber]
 * @property {string} [sample] first characters of the blocked inline code
 */

/**
 * The CSP violations in a report request body. Two formats exist: the
 * Reporting API's `application/reports+json` (an array of reports; `report-to`)
 * and the legacy `application/csp-report` (one `{ "csp-report": … }` object;
 * `report-uri`, which Firefox and Safari still use). Anyone can post here, so
 * only known fields are kept, strings are shortened, and URLs lose their query
 * and fragment (a reset-password page URL carries its token). `null` for a
 * body that is not JSON.
 *
 * @param {string} body
 * @returns {{ violations: CspViolation[], dropped: number } | null}
 */
export function parseCspReports(body) {
  /** @type {unknown} */
  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }

  /** @type {CspViolation[]} */
  const violations = [];
  if (Array.isArray(parsed)) {
    for (const report of parsed) {
      if (report?.type === 'csp-violation' && isObject(report.body)) {
        violations.push(fromReportingApi(report.body));
      }
    }
  } else if (isObject(parsed) && isObject(parsed['csp-report'])) {
    violations.push(fromLegacyReport(parsed['csp-report']));
  } else {
    return null;
  }

  return {
    violations: violations.slice(0, MAX_REPORTS_PER_REQUEST),
    dropped: Math.max(0, violations.length - MAX_REPORTS_PER_REQUEST),
  };
}

/**
 * A `csp-violation` report body of the Reporting API.
 *
 * @param {Record<string, unknown>} body
 * @returns {CspViolation}
 */
function fromReportingApi(body) {
  return compact({
    documentURL: url(body.documentURL),
    blockedURL: url(body.blockedURL),
    effectiveDirective: text(body.effectiveDirective),
    disposition: text(body.disposition),
    sourceFile: url(body.sourceFile),
    lineNumber: number(body.lineNumber),
    columnNumber: number(body.columnNumber),
    sample: text(body.sample),
  });
}

/**
 * A legacy `report-uri` report.
 *
 * @param {Record<string, unknown>} report
 * @returns {CspViolation}
 */
function fromLegacyReport(report) {
  return compact({
    documentURL: url(report['document-uri']),
    blockedURL: url(report['blocked-uri']),
    effectiveDirective: text(
      report['effective-directive'] ?? report['violated-directive']
    ),
    disposition: text(report.disposition),
    sourceFile: url(report['source-file']),
    lineNumber: number(report['line-number']),
    columnNumber: number(report['column-number']),
    sample: text(report['script-sample']),
  });
}

/** @param {unknown} value */
function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** @param {unknown} value */
function text(value) {
  return typeof value === 'string'
    ? value.slice(0, MAX_FIELD_LENGTH)
    : undefined;
}

/** @param {unknown} value */
function number(value) {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

/**
 * A URL without its query and fragment; other values (`inline`, `eval`) as
 * they are.
 *
 * @param {unknown} value
 */
function url(value) {
  const string = text(value);
  if (string === undefined) return undefined;
  const parsed = URL.parse(string);
  if (!parsed || !/^(https?|wss?):$/.test(parsed.protocol)) return string;
  return `${parsed.origin}${parsed.pathname}`;
}

/**
 * `object` without its undefined fields.
 *
 * @template {object} T
 * @param {T} object
 * @returns {T}
 */
function compact(object) {
  return /** @type {T} */ (
    Object.fromEntries(
      Object.entries(object).filter(([, value]) => value !== undefined)
    )
  );
}
