import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  isHtmlResponse,
  MAX_REPORTS_PER_REQUEST,
  parseCspReports,
  withPrivateCaching,
} from '#/libs/content-security-policy.server.js';

/** @param {string | null} cacheControl */
function cacheControlAfter(cacheControl) {
  const headers = new Headers({ 'Content-Type': 'text/html' });
  if (cacheControl !== null) headers.set('Cache-Control', cacheControl);
  return withPrivateCaching(new Response('<p>', { headers })).headers.get(
    'Cache-Control'
  );
}

describe('isHtmlResponse', () => {
  it('matches text/html with any parameters and case', () => {
    const html = (type) =>
      isHtmlResponse(new Response('', { headers: { 'Content-Type': type } }));
    expect(html('text/html')).toBe(true);
    expect(html('Text/HTML; charset=UTF-8')).toBe(true);
    expect(html('application/json')).toBe(false);
    expect(isHtmlResponse(new Response(null))).toBe(false);
  });
});

describe('withPrivateCaching', () => {
  it('makes a page without Cache-Control private', () => {
    expect(cacheControlAfter(null)).toBe('private');
  });

  it('drops what lets shared caches store the page, keeping the rest', () => {
    expect(cacheControlAfter('public, max-age=300, s-maxage=600')).toBe(
      'private, max-age=300'
    );
    expect(cacheControlAfter('no-cache, proxy-revalidate')).toBe(
      'private, no-cache'
    );
  });

  it('keeps private and no-store responses as they are', () => {
    expect(cacheControlAfter('private, max-age=60')).toBe(
      'private, max-age=60'
    );
    expect(cacheControlAfter('no-store')).toBe('no-store');
  });

  it('copies responses with immutable headers', () => {
    const redirect = Response.redirect('https://shop.test/', 302);
    const response = withPrivateCaching(redirect);
    expect(response).not.toBe(redirect);
    expect(response.status).toBe(302);
    expect(response.headers.get('Cache-Control')).toBe('private');
  });
});

describe('parseCspReports', () => {
  it('reads Reporting API reports and skips other report types', () => {
    const result = parseCspReports(
      JSON.stringify([
        {
          type: 'csp-violation',
          body: {
            documentURL: 'https://shop.test/a?b=c#d',
            blockedURL: 'wss://socket.example/live?key=1',
            effectiveDirective: 'connect-src',
            originalPolicy: "default-src 'self'",
            statusCode: 200,
          },
        },
        { type: 'deprecation', body: { id: 'x' } },
        { type: 'csp-violation', body: 'not an object' },
      ])
    );

    expect(result).toEqual({
      violations: [
        {
          documentURL: 'https://shop.test/a',
          blockedURL: 'wss://socket.example/live',
          effectiveDirective: 'connect-src',
        },
      ],
      dropped: 0,
    });
  });

  it('reads legacy reports, falling back to violated-directive', () => {
    const result = parseCspReports(
      JSON.stringify({
        'csp-report': {
          'document-uri': 'https://shop.test/',
          'blocked-uri': 'eval',
          'violated-directive': 'script-src',
          'line-number': 4,
          'column-number': 'x',
          'script-sample': 'eval(1)',
        },
      })
    );

    expect(result?.violations).toEqual([
      {
        documentURL: 'https://shop.test/',
        blockedURL: 'eval',
        effectiveDirective: 'script-src',
        lineNumber: 4,
        sample: 'eval(1)',
      },
    ]);
  });

  it('keeps at most MAX_REPORTS_PER_REQUEST reports and short strings', () => {
    const report = {
      type: 'csp-violation',
      body: { effectiveDirective: 'x'.repeat(1000) },
    };
    const result = parseCspReports(
      JSON.stringify(Array(MAX_REPORTS_PER_REQUEST + 5).fill(report))
    );

    expect(result?.violations.length).toBe(MAX_REPORTS_PER_REQUEST);
    expect(result?.dropped).toBe(5);
    expect(result?.violations[0].effectiveDirective?.length).toBe(300);
  });

  it('returns null for bodies that are not reports', () => {
    expect(parseCspReports('')).toBe(null);
    expect(parseCspReports('{')).toBe(null);
    expect(parseCspReports('{"csp-report": 1}')).toBe(null);
    expect(parseCspReports('"text"')).toBe(null);
    expect(parseCspReports('[]')).toEqual({ violations: [], dropped: 0 });
  });
});
