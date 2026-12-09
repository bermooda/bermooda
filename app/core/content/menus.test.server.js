// app/core/content/menus.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, makePrismaMock, mockModule } from '#/test/helpers/mock.js';

const db = makePrismaMock(['menu', 'menuItem', 'slug', 'page', 'category']);
await mockModule('#/libs/prisma.server.js', { default: db });
await mockModule('#/core/catalog/index.server.js', {
  getTranslations: fn().mockResolvedValue({}),
});
await mockModule('#/core/catalog/translations.server.js', {
  loadCategoryTitleMap: fn().mockResolvedValue(new Map()),
  loadPageTitleMap: fn().mockResolvedValue(new Map()),
});

const { getTranslations } = await import('#/core/catalog/index.server.js');
const { loadCategoryTitleMap, loadPageTitleMap } =
  await import('#/core/catalog/translations.server.js');
const {
  DEFAULT_MENU_HANDLES,
  getMenuByHandle,
  getMenuForAdmin,
  getMenuOrThrow,
  listMenus,
  loadMenuEditorData,
  parseMenuFormInput,
  serializeMenu,
  upsertMenu,
} = await import('#/core/content/menus.server.js');

beforeEach(() => {
  getTranslations.mockResolvedValue({});
  db.slug.findFirst.mockResolvedValue(null);
});

describe('parseMenuFormInput', () => {
  it('defaults the handle and title to main without fields', () => {
    expect(parseMenuFormInput(new FormData())).toEqual({
      handle: 'main',
      title: 'main',
      items: [],
    });
  });

  it('drops a link URL when the item points at a page or category', () => {
    const form = new FormData();
    form.set('handle', 'footer');
    form.set('itemCount', '2');
    form.set('items[0][label]', 'About');
    form.set('items[0][url]', ' /ignored ');
    form.set('items[0][pageId]', 'page-1');
    form.set('items[1][categoryId]', 'cat-1');

    const { items } = parseMenuFormInput(form);

    expect(items).toEqual([
      {
        label: 'About',
        url: null,
        pageId: 'page-1',
        categoryId: null,
        position: 0,
        openInNew: false,
      },
      {
        label: '',
        url: null,
        pageId: null,
        categoryId: 'cat-1',
        position: 1,
        openInNew: false,
      },
    ]);
  });
});

describe('serializeMenu', () => {
  it('counts items from _count, itemCount, the items, or zero', () => {
    const base = { id: 'm1', handle: 'main', title: 'Main' };
    expect(serializeMenu({ ...base, _count: { items: 4 } }).itemCount).toBe(4);
    expect(serializeMenu({ ...base, itemCount: 3 }).itemCount).toBe(3);
    expect(serializeMenu({ ...base, items: [{}, {}] }).itemCount).toBe(2);
    expect(serializeMenu(base).itemCount).toBe(0);
  });
});

describe('listMenus', () => {
  it('lists menus by handle with their item counts', async () => {
    db.menu.findMany.mockResolvedValue([
      { id: 'm1', handle: 'footer', title: 'Footer', _count: { items: 2 } },
    ]);

    expect(await listMenus()).toEqual([
      {
        id: 'm1',
        handle: 'footer',
        title: 'Footer',
        itemCount: 2,
        items: undefined,
      },
    ]);
    expectCalledWith(
      db.menu.findMany,
      match.objectContaining({ orderBy: { handle: 'asc' } })
    );
  });
});

describe('getMenuByHandle', () => {
  it('returns null for an unknown menu', async () => {
    db.menu.findUnique.mockResolvedValue(null);

    expect(await getMenuByHandle('nope')).toBe(null);
  });

  it('builds a sorted tree with translated labels and resolved URLs', async () => {
    db.menu.findUnique.mockResolvedValue({
      id: 'm1',
      handle: 'main',
      title: 'Main',
      items: [
        { id: 'c', label: 'Shoes', categoryId: 'cat-1', position: 2 },
        { id: 'p', label: 'About', pageId: 'page-1', position: 1 },
        { id: 'x', label: 'Sale', url: '/sale', position: 3, openInNew: true },
        { id: 'k', label: 'Child', parentId: 'p', position: 0 },
        { id: 'g', label: 'Gone', pageId: 'page-gone', position: 4 },
      ],
    });
    getTranslations.mockImplementation(async (_type, id) =>
      id === 'p' ? { label: 'Über uns' } : {}
    );
    db.slug.findFirst.mockImplementation(async ({ where }) => {
      if (where.entityId === 'page-1') return { slug: 'ueber-uns' };
      if (where.entityId === 'cat-1') return { slug: 'schuhe' };
      return null;
    });

    const menu = await getMenuByHandle('main', { locale: 'de' });

    expect(menu.items.map((item) => [item.label, item.url])).toEqual([
      ['Über uns', '/ueber-uns'],
      ['Shoes', '/categories/schuhe'],
      ['Sale', '/sale'],
      ['Gone', '#'],
    ]);
    expect(menu.items[0].children.map((child) => child.label)).toEqual([
      'Child',
    ]);
    expect(menu.items[2].openInNew).toBe(true);
    expectCalledWith(
      db.slug.findFirst,
      match.objectContaining({
        where: match.objectContaining({ entityId: 'page-1', locale: 'de' }),
      })
    );
  });
});

describe('getMenuOrThrow', () => {
  it('returns the admin menu', async () => {
    const menu = { id: 'm1', handle: 'main', items: [] };
    db.menu.findUnique.mockResolvedValue(menu);

    expect(await getMenuOrThrow('main')).toBe(menu);
  });

  it('throws a 404 error for an unknown handle', async () => {
    db.menu.findUnique.mockResolvedValue(null);

    await expect(getMenuOrThrow('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
      handle: 'nope',
    });
  });
});

describe('upsertMenu', () => {
  it('replaces the items with defaults for missing fields', async () => {
    db.menu.upsert.mockResolvedValue({ id: 'm1', handle: 'main' });

    await upsertMenu('main', {
      items: [
        {},
        { label: 'Sale', url: '/sale', position: 2, openInNew: true },
      ],
    });

    expectCalledWith(
      db.menu.upsert,
      match.objectContaining({
        create: { handle: 'main', title: 'main' },
        update: { title: 'main' },
      })
    );
    expectCalledWith(db.menuItem.deleteMany, { where: { menuId: 'm1' } });
    expect(
      db.menuItem.create.mock.calls.map((c) => c.arguments[0].data)
    ).toEqual([
      {
        menuId: 'm1',
        parentId: null,
        label: '',
        url: null,
        pageId: null,
        categoryId: null,
        position: 0,
        openInNew: false,
      },
      {
        menuId: 'm1',
        parentId: null,
        label: 'Sale',
        url: '/sale',
        pageId: null,
        categoryId: null,
        position: 2,
        openInNew: true,
      },
    ]);
  });

  it('keeps a given title and creates no items without them', async () => {
    db.menu.upsert.mockResolvedValue({ id: 'm2', handle: 'footer' });

    await upsertMenu('footer', { title: 'Footer' });
    await upsertMenu('footer');

    expectCalledWith(
      db.menu.upsert,
      match.objectContaining({ update: { title: 'Footer' } })
    );
    expect(db.menuItem.create).toHaveBeenCalledTimes(0);
  });
});

describe('loadMenuEditorData', () => {
  it('loads the menus, the menu and the page and category options', async () => {
    db.menu.findMany.mockResolvedValue([]);
    db.menu.findUnique.mockResolvedValue({ id: 'm1', handle: 'main' });
    db.page.findMany.mockResolvedValue([
      { id: 'page-1-abcdef' },
      { id: 'page-2-abcdef' },
    ]);
    db.category.findMany.mockResolvedValue([{ id: 'cat-1-abcdef' }]);
    loadPageTitleMap.mockResolvedValue(new Map([['page-1-abcdef', 'About']]));
    loadCategoryTitleMap.mockResolvedValue(
      new Map([['cat-1-abcdef', 'Shoes']])
    );

    const data = await loadMenuEditorData('main', { locale: 'de' });

    expect(data.handle).toBe('main');
    expect(data.menu).toEqual({ id: 'm1', handle: 'main' });
    expect(data.menuHandles).toBe(DEFAULT_MENU_HANDLES);
    expect(data.pages).toEqual([
      { id: 'page-1-abcdef', title: 'About' },
      { id: 'page-2-abcdef', title: 'page-2-a' },
    ]);
    expect(data.categories).toEqual([{ id: 'cat-1-abcdef', title: 'Shoes' }]);
    expectCalledWith(
      loadPageTitleMap,
      ['page-1-abcdef', 'page-2-abcdef'],
      'de'
    );
  });

  it('defaults to the en locale', async () => {
    db.menu.findMany.mockResolvedValue([]);
    db.menu.findUnique.mockResolvedValue(null);
    db.page.findMany.mockResolvedValue([]);
    db.category.findMany.mockResolvedValue([]);

    await loadMenuEditorData('footer');

    expectCalledWith(loadCategoryTitleMap, [], 'en');
    expect(await getMenuForAdmin('footer')).toBe(null);
  });
});
