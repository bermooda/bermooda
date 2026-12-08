import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#/core/catalog/index.server.js', () => ({
  listProducts: vi.fn(),
  listCategories: vi.fn(),
}));

vi.mock('#/core/storefront/page-context.server.js', () => ({
  loadStorefrontPageContext: vi.fn().mockResolvedValue({
    themeId: 'default',
    locale: 'en',
    currency: 'USD',
    themeSettings: {},
  }),
}));

vi.mock('#/core/reviews/index.server.js', () => ({
  attachReviewSummaries: vi.fn(async (products) => products),
}));

vi.mock('#/core/seo/index.server.js', () => ({
  buildOrganizationJsonLd: vi
    .fn()
    .mockResolvedValue({ '@type': 'Organization' }),
  buildSiteMeta: vi.fn().mockResolvedValue([{ title: 'bermooda' }]),
  buildWebSiteJsonLd: vi.fn().mockResolvedValue({ '@type': 'WebSite' }),
}));

vi.mock('#/core/themes/index.server.js', () => ({
  getSlotBlocksMap: vi.fn(),
}));

import { listCategories, listProducts } from '#/core/catalog/index.server.js';
import { loadHomePage } from '#/core/storefront/home.server.js';
import { loadStorefrontPageContext } from '#/core/storefront/page-context.server.js';
import { getSlotBlocksMap } from '#/core/themes/index.server.js';

describe('loadHomePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    expect(data.slotBlocks).toEqual({
      'home.hero': [
        { pluginId: 'hero-plugin', component: expect.any(Function) },
      ],
      'home.featured': [
        { pluginId: 'featured-plugin', component: expect.any(Function) },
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
