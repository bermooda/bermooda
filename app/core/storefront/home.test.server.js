import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/core/catalog/index.server.js', {
  listProducts: fn(),
  listCategories: fn(),
});
await mockModule('#/core/reviews/index.server.js', {
  attachReviewSummaries: fn(async (products) => products),
});
await mockModule('#/core/seo/index.server.js', {
  buildOrganizationJsonLd: fn().mockResolvedValue({ '@type': 'Organization' }),
  buildSiteMeta: fn().mockResolvedValue([{ title: 'bermooda' }]),
  buildWebSiteJsonLd: fn().mockResolvedValue({ '@type': 'WebSite' }),
});
await mockModule('#/core/themes/index.server.js', {
  getSlotBlocksMap: fn(),
});
await mockModule('#/core/storefront/page-context.server.js', {
  loadStorefrontPageContext: fn().mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
    themeSettings: {},
  }),
});

const { listCategories, listProducts } =
  await import('#/core/catalog/index.server.js');
const { loadHomePage } = await import('#/core/storefront/home.server.js');
const { loadStorefrontPageContext } =
  await import('#/core/storefront/page-context.server.js');
const { getSlotBlocksMap } = await import('#/core/themes/index.server.js');

describe('loadHomePage', () => {
  beforeEach(() => {
    clearAllMocks();
    loadStorefrontPageContext.mockResolvedValue({
      themeId: 'default',
      locale: 'en',
      currency: 'USD',
      themeSettings: {},
    });
  });

  it('loads slot block maps for the home hero and featured slots', async () => {
    listProducts.mockResolvedValue({ products: [{ id: 'prod_1' }] });
    listCategories.mockResolvedValue([{ id: 'cat_1', title: 'Dining' }]);
    getSlotBlocksMap.mockResolvedValue({
      'home.hero': [{ pluginId: 'hero-plugin', component: () => null }],
      'home.featured': [{ pluginId: 'featured-plugin', component: () => null }],
    });

    const data = await loadHomePage({
      request: new Request('http://localhost/'),
    });

    expect(getSlotBlocksMap).toHaveBeenCalledWith([
      'home.hero',
      'home.featured',
    ]);
    expectEqual(data.slotBlocks, {
      'home.hero': [
        { pluginId: 'hero-plugin', component: match.any(Function) },
      ],
      'home.featured': [
        { pluginId: 'featured-plugin', component: match.any(Function) },
      ],
    });
    expect(data.themeSettings).toEqual({});
    expect(data.jsonLd).toEqual([
      { '@type': 'Organization' },
      { '@type': 'WebSite' },
    ]);
    expect(data.metaTags).toEqual([{ title: 'bermooda' }]);
  });

  it('forwards themeSettings from page context to the home page props', async () => {
    loadStorefrontPageContext.mockResolvedValue({
      themeId: 'default',
      locale: 'en',
      currency: 'USD',
      themeSettings: { accentColor: '#111' },
    });
    listProducts.mockResolvedValue({ products: [] });
    listCategories.mockResolvedValue([]);
    getSlotBlocksMap.mockResolvedValue({});

    const data = await loadHomePage({
      request: new Request('http://localhost/'),
    });

    expect(data.themeSettings).toEqual({ accentColor: '#111' });
  });
});
