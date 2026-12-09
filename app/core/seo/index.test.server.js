// app/core/seo/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Slug } from '#/libs/db/schema/index.server.js';

import { resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/libs/config/index.js', {
  default: { baseUrl: 'https://shop.example' },
});

await mockModule('#/core/settings/index.server.js', {
  get: fn(),
  getMany: fn(),
});

await mockModule('#/core/catalog/index.server.js', {
  listProducts: fn(),
});

await mockModule('#/core/collections/index.server.js', {
  listCollections: fn(),
});

await mockModule('#/core/content/index.server.js', {
  listPublishedPages: fn(),
});

const { listProducts } = await import('#/core/catalog/index.server.js');
const { listCollections } = await import('#/core/collections/index.server.js');
const { listPublishedPages } = await import('#/core/content/index.server.js');
const {
  buildCanonicalUrl,
  buildProductJsonLd,
  buildMeta,
  buildRobotsTxt,
  buildSiteMeta,
  buildSitemapXml,
  formatPageTitle,
  normalizeTwitterHandle,
  resolveRobotsMeta,
} = await import('#/core/seo/index.server.js');
const { serializeJsonLd } = await import('#/core/seo/input/index.js');
const { get: settingsGet, getMany: settingsGetMany } =
  await import('#/core/settings/index.server.js');
const { SETTING_KEYS } = await import('#/core/settings/keys.js');

const request = new Request('https://shop.example/products/foo');

function mockSeoSettings(overrides = {}) {
  settingsGetMany.mockResolvedValue({
    [SETTING_KEYS.SEO_META_TITLE]: overrides.metaTitle ?? null,
    [SETTING_KEYS.SEO_META_DESCRIPTION]: overrides.metaDescription ?? null,
    [SETTING_KEYS.SEO_OG_IMAGE_URL]: overrides.ogImageUrl ?? null,
    [SETTING_KEYS.SEO_TITLE_TEMPLATE]: overrides.titleTemplate ?? null,
    [SETTING_KEYS.SEO_ALLOW_INDEXING]: overrides.allowIndexing ?? null,
    [SETTING_KEYS.SEO_GOOGLE_SITE_VERIFICATION]:
      overrides.googleSiteVerification ?? null,
    [SETTING_KEYS.SEO_BING_SITE_VERIFICATION]:
      overrides.bingSiteVerification ?? null,
    [SETTING_KEYS.SEO_TWITTER_HANDLE]: overrides.twitterHandle ?? null,
    [SETTING_KEYS.SHOP_NAME]: overrides.shopName ?? 'My Shop',
  });
}

beforeEach(() => {
  clearAllMocks();
});

describe('buildCanonicalUrl', () => {
  it('builds absolute URL from request', () => {
    expect(buildCanonicalUrl(request, '/about')).toBe(
      'https://shop.example/about'
    );
  });

  it('keeps the request host (sales-channel domains) with the baseUrl scheme', () => {
    const channelRequest = new Request('http://shop.example.de/');
    expect(buildCanonicalUrl(channelRequest, '/about')).toBe(
      'https://shop.example.de/about'
    );
  });

  it('ignores forged X-Forwarded-Host and X-Forwarded-Proto', () => {
    const forged = new Request('https://shop.example/', {
      headers: {
        'X-Forwarded-Host': 'evil.example',
        'X-Forwarded-Proto': 'http',
      },
    });
    expect(buildCanonicalUrl(forged, '/about')).toBe(
      'https://shop.example/about'
    );
  });
});

describe('buildMeta', () => {
  it('returns title, description, canonical, and alternates', () => {
    const tags = buildMeta({
      title: 'About',
      description: 'About us',
      canonical: 'https://shop.example/about',
      alternates: [
        {
          tagName: 'link',
          rel: 'alternate',
          hrefLang: 'en',
          href: 'https://shop.example/about',
        },
      ],
    });

    expect(tags[0]).toEqual({ title: 'About' });
    expect(tags.some((t) => t.rel === 'canonical')).toBe(true);
    expect(tags.some((t) => t.hrefLang === 'en')).toBe(true);
    expect(tags.some((t) => t.property === 'og:title')).toBe(true);
  });

  it('includes Open Graph and Twitter tags when image is provided', () => {
    const tags = buildMeta({
      title: 'Home',
      description: 'Welcome',
      canonical: 'https://shop.example/',
      image: 'https://cdn.example/hero.jpg',
    });

    expect(tags.some((t) => t.property === 'og:image')).toBe(true);
    expect(tags.some((t) => t.name === 'twitter:card')).toBe(true);
    expect(tags.find((t) => t.property === 'og:image')?.content).toBe(
      'https://cdn.example/hero.jpg'
    );
  });

  it('includes verification and twitter:site tags when configured', () => {
    const tags = buildMeta({
      title: 'Home',
      twitterHandle: '@myshop',
      googleSiteVerification: 'google-token',
      bingSiteVerification: 'bing-token',
    });

    expect(tags.find((t) => t.name === 'twitter:site')?.content).toBe(
      '@myshop'
    );
    expect(
      tags.find((t) => t.name === 'google-site-verification')?.content
    ).toBe('google-token');
    expect(tags.find((t) => t.name === 'msvalidate.01')?.content).toBe(
      'bing-token'
    );
  });
});

describe('formatPageTitle', () => {
  const seo = {
    metaTitle: 'My Shop',
    shopName: 'My Shop',
    titleTemplate: '{pageTitle} | {shopName}',
  };

  it('uses meta title on the homepage', () => {
    expect(formatPageTitle('Ignored', seo, { isHomepage: true })).toBe(
      'My Shop'
    );
  });

  it('applies the title template on inner pages', () => {
    expect(formatPageTitle('Blue Mug', seo)).toBe('Blue Mug | My Shop');
  });
});

describe('resolveRobotsMeta', () => {
  it('prefers explicit page robots directives', () => {
    expect(resolveRobotsMeta({ allowIndexing: true }, 'noindex')).toBe(
      'noindex'
    );
  });

  it('blocks indexing when allowIndexing is false', () => {
    expect(resolveRobotsMeta({ allowIndexing: false })).toBe(
      'noindex, nofollow'
    );
  });
});

describe('normalizeTwitterHandle', () => {
  it('strips leading @ characters', () => {
    expect(normalizeTwitterHandle('@myshop')).toBe('myshop');
  });
});

describe('buildRobotsTxt', () => {
  it('disallows all crawlers when indexing is disabled', async () => {
    mockSeoSettings({ allowIndexing: false });

    const body = await buildRobotsTxt(request);

    expect(body).toContain('Disallow: /');
    expect(body).not.toContain('Sitemap:');
  });

  it('includes sitemap and storefront disallow rules when indexing is enabled', async () => {
    mockSeoSettings({ allowIndexing: true });

    const body = await buildRobotsTxt(request);

    expect(body).toContain('Sitemap: https://shop.example/sitemap.xml');
    expect(body).toContain('Disallow: /admin');
    expect(body).toContain('Disallow: /checkout');
  });
});

describe('buildProductJsonLd', () => {
  it('includes Product, Offer, and AggregateRating when reviews exist', () => {
    const jsonLd = buildProductJsonLd(
      {
        id: 'p1',
        title: 'Mug',
        slug: 'mug',
        description: 'A nice mug',
        variants: [
          {
            inventoryTracked: true,
            inventoryCount: 5,
            prices: [{ currency: 'USD', priceCents: 1999 }],
          },
        ],
        media: [{ media: { url: 'https://cdn.example/mug.jpg' } }],
      },
      {
        locale: 'en',
        currency: 'USD',
        request,
        reviewSummary: { averageRating: 4.8, count: 12 },
      }
    );

    expect(jsonLd['@type']).toBe('Product');
    expect(jsonLd.offers.price).toBe('19.99');
    expect(jsonLd.aggregateRating.reviewCount).toBe(12);
  });
});

describe('serializeJsonLd', () => {
  it('escapes angle brackets', () => {
    expect(serializeJsonLd({ x: '<script>' })).not.toContain('<script>');
  });
});

describe('buildSiteMeta', () => {
  it('uses shop SEO settings with fallbacks', async () => {
    mockSeoSettings({
      metaTitle: 'My Shop',
      metaDescription: 'Best products online',
      ogImageUrl: 'https://cdn.example/og.jpg',
      allowIndexing: true,
    });

    const tags = await buildSiteMeta({ request, path: '/' });

    expect(tags[0]).toEqual({ title: 'My Shop' });
    expect(tags.some((t) => t.name === 'description')).toBe(true);
    expect(tags.find((t) => t.property === 'og:image')?.content).toBe(
      'https://cdn.example/og.jpg'
    );
  });
});

describe('buildAlternateLinks', () => {
  it('returns hreflang links for each locale slug row', async () => {
    const { buildAlternateLinks } = await import('#/core/seo/index.server.js');
    await resetDatabase();
    for (const [locale, slug] of [
      ['en', 'about'],
      ['de', 'ueber-uns'],
    ]) {
      await insertRow(Slug, {
        entityType: 'page',
        entityId: 'page_1',
        locale,
        slug,
      });
    }

    const links = await buildAlternateLinks({
      entityType: 'page',
      entityId: 'page_1',
      request,
      path: '/about',
    });

    expect(links).toHaveLength(2);
    expect(links.map((link) => link.hrefLang).sort()).toEqual(['de', 'en']);
  });
});

describe('buildSitemapXml', () => {
  it('returns empty output when indexing is disabled', async () => {
    mockSeoSettings({ allowIndexing: false });

    const result = await buildSitemapXml({ request });

    expect(result.allowIndexing).toBe(false);
    expect(result.xml).toBe('');
    expect(listProducts).not.toHaveBeenCalled();
  });

  it('includes products, categories, collections, and CMS pages', async () => {
    mockSeoSettings({ allowIndexing: true });
    settingsGet.mockResolvedValue('en');
    listPublishedPages.mockResolvedValue([
      { slug: 'about', updatedAt: new Date('2026-01-02') },
    ]);
    listProducts.mockResolvedValue({
      products: [
        {
          slug: 'mug',
          updatedAt: new Date('2026-01-03'),
        },
      ],
    });
    listCollections.mockResolvedValue({
      collections: [
        {
          handle: 'summer',
          updatedAt: new Date('2026-01-04'),
        },
      ],
    });
    await resetDatabase();
    await insertRow(Slug, {
      entityType: 'category',
      entityId: 'cat_1',
      locale: 'en',
      slug: 'drinkware',
      canonical: true,
    });
    await insertRow(Slug, {
      entityType: 'category',
      entityId: 'cat_1',
      locale: 'de',
      slug: 'trinkgefaesse',
      canonical: true,
    });

    const result = await buildSitemapXml({ request });

    expect(result.allowIndexing).toBe(true);
    expect(result.xml).toContain('https://shop.example/products/mug');
    expect(result.xml).toContain('https://shop.example/categories/drinkware');
    expect(result.xml).not.toContain('trinkgefaesse');
    expect(result.xml).toContain('https://shop.example/collections/summer');
    expect(result.xml).toContain('https://shop.example/about');
  });
});
