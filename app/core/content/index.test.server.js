// app/core/content/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Page, Slug, Translation } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectEqual, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

await mockModule('#/utils/logger.server.js', {
  default: { info: fn(), error: fn() },
});
await mockModule('#/core/catalog/translations.server.js', {
  loadCategoryTitleMap: fn(),
  loadPageTitleMap: fn(),
  withTranslations: fn((base, translations) => ({
    ...base,
    ...translations,
  })),
});
await mockModule('#/core/settings/index.server.js', {
  getEnabledLocales: fn().mockResolvedValue(['en']),
});
await mockModule('#/core/catalog/index.server.js', {
  getTranslations: fn(),
  resolveSlug: fn(),
  setSlug: fn(),
  setTranslation: fn(),
});

const { getTranslations, resolveSlug, setSlug, setTranslation } =
  await import('#/core/catalog/index.server.js');
const { loadPageTitleMap } =
  await import('#/core/catalog/translations.server.js');
const {
  buildPageSearchWhere,
  createPage,
  deletePage,
  getPage,
  getPageBySlug,
  listPublishedPages,
  loadPageEditorData,
  isReservedPageSlug,
  listPages,
  listPagesAdmin,
  parseCreatePageInput,
  parseMenuFormInput,
  parsePageFormInput,
  parsePageListParams,
  parseUpdatePageInput,
  serializePageListItem,
  updatePage,
  validatePageSlug,
} = await import('#/core/content/index.server.js');

/**
 * @param {string} entityId
 * @param {string} slug
 * @param {string} [locale]
 */
function insertPageSlug(entityId, slug, locale = 'en') {
  return insertRow(Slug, {
    entityType: 'page',
    entityId,
    slug,
    locale,
    canonical: true,
  });
}

beforeEach(async () => {
  await resetDatabase();
  clearAllMocks();
});

describe('isReservedPageSlug', () => {
  it('blocks reserved slugs', () => {
    expect(isReservedPageSlug('cart')).toBe(true);
    expect(isReservedPageSlug('about')).toBe(false);
  });
});

describe('validatePageSlug', () => {
  it('rejects invalid slugs', () => {
    expect(() => validatePageSlug('')).toThrow(/Slug is required/);
    expect(() => validatePageSlug('About Us')).toThrow(/lowercase/);
    expect(() => validatePageSlug('cart')).toThrow(/reserved/);
  });

  it('accepts valid slugs', () => {
    expect(validatePageSlug('about-us')).toBe('about-us');
  });
});

describe('parsePageListParams', () => {
  it('parses pagination and filters', () => {
    const params = parsePageListParams(
      new URLSearchParams('page=2&limit=10&status=published&q=about')
    );
    expect(params).toEqual({
      page: 2,
      limit: 10,
      status: 'published',
      q: 'about',
    });
  });

  it('rejects invalid status', () => {
    expect(() =>
      parsePageListParams(new URLSearchParams('status=archived'))
    ).toThrow(/Invalid page status/);
  });
});

describe('parseCreatePageInput', () => {
  it('requires title when slug is provided', () => {
    expect(() =>
      parseCreatePageInput({ slug: 'about', translations: { title: ' ' } })
    ).toThrow(/Title is required/);
  });
});

describe('parsePageFormInput', () => {
  it('parses delete intent', () => {
    const formData = new FormData();
    formData.set('intent', 'delete');
    expect(parsePageFormInput(formData)).toEqual({ intent: 'delete' });
  });

  it('parses update fields', () => {
    const formData = new FormData();
    formData.set('locale', 'en');
    formData.set('status', 'published');
    formData.set('slug', 'about');
    formData.set('title', 'About');
    formData.set('body', 'Hello');

    expect(parsePageFormInput(formData)).toEqual({
      locale: 'en',
      status: 'published',
      slug: 'about',
      translations: {
        title: 'About',
        body: 'Hello',
        metaTitle: '',
        metaDescription: '',
      },
    });
  });
});

describe('parseMenuFormInput', () => {
  it('skips empty menu items', () => {
    const formData = new FormData();
    formData.set('handle', 'main');
    formData.set('title', 'Main menu');
    formData.set('itemCount', '2');
    formData.set('items[0][label]', 'Home');
    formData.set('items[0][url]', '/');
    formData.set('items[0][position]', '0');

    const parsed = parseMenuFormInput(formData);
    expect(parsed.handle).toBe('main');
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({ label: 'Home', url: '/' });
  });
});

describe('serializePageListItem', () => {
  it('serializes timestamps and optional title/slug', () => {
    const serialized = serializePageListItem(
      {
        id: 'page_1',
        status: 'draft',
        type: 'page',
        publishedAt: null,
        updatedAt: new Date('2026-01-02T00:00:00.000Z'),
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      { title: 'About', slug: 'about' }
    );

    expect(serialized).toEqual({
      id: 'page_1',
      title: 'About',
      slug: 'about',
      status: 'draft',
      type: 'page',
      publishedAt: null,
      updatedAt: '2026-01-02T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('buildPageSearchWhere', () => {
  it('filters by slug search', async () => {
    await insertPageSlug('page_1', 'about-us');
    await insertPageSlug('page_2', 'about', 'de');
    await insertPageSlug('page_3', 'contact');

    const where = await buildPageSearchWhere({ q: 'ABOUT', status: 'all' });
    expect(where.id.in.sort()).toEqual(['page_1', 'page_2']);
    expect(await buildPageSearchWhere({ status: 'draft' })).toEqual({
      status: 'draft',
    });
  });
});

describe('getPageBySlug', () => {
  it('returns null for reserved slugs', async () => {
    const result = await getPageBySlug('search');
    expect(result).toBeNull();
    expect(resolveSlug).not.toHaveBeenCalled();
  });

  it('returns null for draft pages on storefront', async () => {
    const page = await insertRow(Page, { status: 'draft' });
    resolveSlug.mockResolvedValue({
      entityType: 'page',
      entityId: page.id,
      locale: 'en',
    });

    const result = await getPageBySlug('about', { requirePublished: true });
    expect(result).toBeNull();
  });

  it('returns published page with translations', async () => {
    const page = await insertRow(Page, { status: 'published' });
    await insertPageSlug(page.id, 'about');
    resolveSlug.mockResolvedValue({
      entityType: 'page',
      entityId: page.id,
      locale: 'en',
    });
    getTranslations.mockResolvedValue({ title: 'About', body: 'Hello' });

    const result = await getPageBySlug('about', { locale: 'en' });
    expect(result.title).toBe('About');
    expect(result.slug).toBe('about');
  });
});

describe('createPage', () => {
  it('creates draft page with translations and slug', async () => {
    const page = await createPage({
      slug: 'about',
      locale: 'en',
      translations: { title: 'About' },
    });

    expect(page).toMatchObject({ status: 'draft', publishedAt: null });
    expect(await getPage(page.id)).toMatchObject({ id: page.id });
    expect(setTranslation).toHaveBeenCalledWith(
      'page',
      page.id,
      'en',
      'title',
      'About'
    );
    expect(setSlug).toHaveBeenCalledWith('page', page.id, 'en', 'about');
  });
});

describe('updatePage', () => {
  it('throws when page is missing', async () => {
    await expect(
      updatePage('missing', { status: 'draft' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('publishes and unpublishes a page', async () => {
    const page = await insertRow(Page, { status: 'draft' });

    const published = await updatePage(page.id, { status: 'published' });
    expect(published.publishedAt).toBeInstanceOf(Date);

    const draft = await updatePage(page.id, { status: 'draft' });
    expect(draft).toMatchObject({ status: 'draft', publishedAt: null });
  });
});

describe('deletePage', () => {
  it('throws when page is missing', async () => {
    await expect(deletePage('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('deletes the page with its translations and slugs', async () => {
    const page = await insertRow(Page, {});
    const other = await insertRow(Page, {});
    await insertPageSlug(page.id, 'about');
    await insertPageSlug(other.id, 'contact');
    await insertRow(Translation, {
      entityType: 'page',
      entityId: page.id,
      locale: 'en',
      field: 'title',
      value: 'About',
    });

    await deletePage(page.id);

    expect(await getPage(page.id)).toBeNull();
    expect(await db.$count(Translation)).toBe(0);
    expect((await db.query.slug.findMany()).map((row) => row.slug)).toEqual([
      'contact',
    ]);
  });
});

describe('loadPageEditorData', () => {
  it('maps translations and slugs by locale', async () => {
    const page = await insertRow(Page, {});
    await insertPageSlug(page.id, 'about');
    await insertPageSlug(page.id, 'ueber-uns', 'de');
    await insertRow(Translation, {
      entityType: 'page',
      entityId: page.id,
      locale: 'de',
      field: 'title',
      value: 'Über uns',
    });

    const data = await loadPageEditorData(page.id);

    expect(data.translationMap).toEqual({ de: { title: 'Über uns' } });
    expect(data.slugMap).toEqual({ en: 'about', de: 'ueber-uns' });
    expect(data.locales).toEqual(['en']);
  });
});

describe('listPages', () => {
  it('paginates admin list with serialized titles', async () => {
    const page = await insertRow(Page, { status: 'draft', position: 0 });
    await insertRow(Page, { status: 'draft', position: 1 });
    await insertPageSlug(page.id, 'about');
    loadPageTitleMap.mockResolvedValue(new Map([[page.id, 'About']]));

    const result = await listPages({ page: 1, limit: 1 });
    expectEqual(result.pages, [
      match.objectContaining({ id: page.id, title: 'About', slug: 'about' }),
    ]);
    expect(result.total).toBe(2);
  });
});

describe('listPagesAdmin', () => {
  it('returns status counts for admin index', async () => {
    await insertRow(Page, { status: 'published' });
    await insertRow(Page, { status: 'published' });
    await insertRow(Page, { status: 'draft' });
    loadPageTitleMap.mockResolvedValue(new Map());

    const result = await listPagesAdmin(new URLSearchParams());
    expect(result.total).toBe(3);
    expect(result.publishedCount).toBe(2);
    expect(result.draftCount).toBe(1);
    expect(result.pages).toHaveLength(3);
  });
});

describe('listPublishedPages', () => {
  it('lists published pages by position with their slugs', async () => {
    const second = await insertRow(Page, { status: 'published', position: 1 });
    const first = await insertRow(Page, { status: 'published', position: 0 });
    await insertRow(Page, { status: 'draft', position: 0 });
    await insertPageSlug(first.id, 'first');

    const pages = await listPublishedPages();

    expect(pages.map((page) => [page.id, page.slug])).toEqual([
      [first.id, 'first'],
      [second.id, null],
    ]);
  });
});

describe('parseUpdatePageInput', () => {
  it('rejects reserved slug updates', () => {
    expect(() => parseUpdatePageInput({ slug: 'cart' })).toThrow(/reserved/);
  });
});
