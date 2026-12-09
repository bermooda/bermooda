import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/seo/index.server.js', { buildSitemapXml: fn() });

const { buildSitemapXml } = await import('#/core/seo/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

describe('GET /sitemap.xml', () => {
  it('serves the sitemap with its byte length', async () => {
    const xml = '<?xml version="1.0"?><urlset><loc>/é</loc></urlset>';
    buildSitemapXml.mockResolvedValue({ xml, allowIndexing: true });

    const response = await fetchApp('/sitemap.xml');

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/xml');
    expect(response.headers.get('Content-Length')).toBe(
      String(Buffer.byteLength(xml))
    );
    expect(await response.text()).toBe(xml);
  });

  it('answers 404 when the shop is not indexable', async () => {
    buildSitemapXml.mockResolvedValue({ xml: '', allowIndexing: false });

    const response = await fetchApp('/sitemap.xml');

    expect(response.status).toBe(404);
  });

  it('serves HEAD from the GET handler', async () => {
    buildSitemapXml.mockResolvedValue({
      xml: '<urlset/>',
      allowIndexing: true,
    });

    const response = await fetchApp('/sitemap.xml', { method: 'HEAD' });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('');
  });
});
