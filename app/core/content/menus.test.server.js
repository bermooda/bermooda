// app/core/content/menus.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  Category,
  Menu,
  MenuItem,
  Page,
  Slug,
} from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { expectCalledWith } from '#/test/helpers/expect.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';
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

beforeEach(async () => {
  await resetDatabase();
  getTranslations.mockResolvedValue({});
  loadPageTitleMap.mockResolvedValue(new Map());
  loadCategoryTitleMap.mockResolvedValue(new Map());
});

/** @param {string} handle @param {string} [title] */
function insertMenu(handle, title = handle) {
  return insertRow(Menu, { handle, title });
}

/** @param {string} menuId */
async function storedItems(menuId) {
  const items = await db.query.menuItem.findMany({
    where: { menuId },
    orderBy: { position: 'asc' },
  });
  return items.map(
    ({ id: _id, createdAt: _c, updatedAt: _u, ...item }) => item
  );
}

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
    const footer = await insertMenu('footer', 'Footer');
    const main = await insertMenu('main', 'Main');
    for (const position of [0, 1]) {
      await insertRow(MenuItem, { menuId: footer.id, label: 'x', position });
    }

    expect(await listMenus()).toEqual([
      {
        id: footer.id,
        handle: 'footer',
        title: 'Footer',
        itemCount: 2,
        items: undefined,
      },
      {
        id: main.id,
        handle: 'main',
        title: 'Main',
        itemCount: 0,
        items: undefined,
      },
    ]);
  });
});

describe('getMenuByHandle', () => {
  it('returns null for an unknown menu', async () => {
    expect(await getMenuByHandle('nope')).toBe(null);
  });

  it('builds a sorted tree with translated labels and resolved URLs', async () => {
    const menu = await insertMenu('main', 'Main');
    const [aboutPage, gonePage] = [
      await insertRow(Page, {}),
      await insertRow(Page, {}),
    ];
    const shoes = await insertRow(Category, {});
    for (const [entityType, entityId, slug, locale] of [
      ['page', aboutPage.id, 'ueber-uns', 'de'],
      ['page', aboutPage.id, 'about', 'en'],
      ['category', shoes.id, 'schuhe', 'de'],
    ]) {
      await insertRow(Slug, {
        entityType,
        entityId,
        slug,
        locale,
        canonical: true,
      });
    }
    const item = (values) =>
      insertRow(MenuItem, { menuId: menu.id, ...values });
    await item({ label: 'Shoes', categoryId: shoes.id, position: 2 });
    const about = await item({
      label: 'About',
      pageId: aboutPage.id,
      position: 1,
    });
    await item({ label: 'Sale', url: '/sale', position: 3, openInNew: true });
    await item({ label: 'Child', parentId: about.id, position: 0 });
    await item({ label: 'Gone', pageId: gonePage.id, position: 4 });
    getTranslations.mockImplementation(async (_type, id) =>
      id === about.id ? { label: 'Über uns' } : {}
    );

    const result = await getMenuByHandle('main', { locale: 'de' });

    expect(result.items.map((i) => [i.label, i.url])).toEqual([
      ['Über uns', '/ueber-uns'],
      ['Shoes', '/categories/schuhe'],
      ['Sale', '/sale'],
      ['Gone', '#'],
    ]);
    expect(result.items[0].children.map((child) => child.label)).toEqual([
      'Child',
    ]);
    expect(result.items[2].openInNew).toBe(true);
  });
});

describe('getMenuOrThrow', () => {
  it('returns the admin menu with items by position', async () => {
    const menu = await insertMenu('main');
    await insertRow(MenuItem, { menuId: menu.id, label: 'B', position: 1 });
    await insertRow(MenuItem, { menuId: menu.id, label: 'A', position: 0 });

    const result = await getMenuOrThrow('main');

    expect(result.id).toBe(menu.id);
    expect(result.items.map((i) => i.label)).toEqual(['A', 'B']);
  });

  it('throws a 404 error for an unknown handle', async () => {
    await expect(getMenuOrThrow('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      status: 404,
      handle: 'nope',
    });
  });
});

describe('upsertMenu', () => {
  it('replaces the items with defaults for missing fields', async () => {
    const menu = await insertMenu('main', 'Old');
    await insertRow(MenuItem, { menuId: menu.id, label: 'Old item' });

    const result = await upsertMenu('main', {
      items: [
        {},
        { label: 'Sale', url: '/sale', position: 2, openInNew: true },
      ],
    });

    expect(result).toMatchObject({ id: menu.id, title: 'main' });
    expect(await storedItems(menu.id)).toEqual([
      {
        menuId: menu.id,
        parentId: null,
        label: '',
        url: null,
        pageId: null,
        categoryId: null,
        position: 0,
        openInNew: false,
      },
      {
        menuId: menu.id,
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

  it('creates the menu, keeps a given title and creates no items without them', async () => {
    const created = await upsertMenu('footer', { title: 'Footer' });
    const again = await upsertMenu('footer', { title: 'Footer' });

    expect(again.id).toBe(created.id);
    expect(created.title).toBe('Footer');
    expect(await storedItems(created.id)).toEqual([]);
  });
});

describe('loadMenuEditorData', () => {
  it('loads the menus, the menu and the published page and category options', async () => {
    const menu = await insertMenu('main');
    const page1 = await insertRow(Page, { status: 'published', position: 0 });
    const page2 = await insertRow(Page, { status: 'published', position: 1 });
    await insertRow(Page, { status: 'draft', position: 2 });
    const category = await insertRow(Category, {});
    loadPageTitleMap.mockResolvedValue(new Map([[page1.id, 'About']]));
    loadCategoryTitleMap.mockResolvedValue(new Map([[category.id, 'Shoes']]));

    const data = await loadMenuEditorData('main', { locale: 'de' });

    expect(data.handle).toBe('main');
    expect(data.menu?.id).toBe(menu.id);
    expect(data.menuHandles).toBe(DEFAULT_MENU_HANDLES);
    expect(data.pages).toEqual([
      { id: page1.id, title: 'About' },
      { id: page2.id, title: page2.id.slice(0, 8) },
    ]);
    expect(data.categories).toEqual([{ id: category.id, title: 'Shoes' }]);
    expectCalledWith(loadPageTitleMap, [page1.id, page2.id], 'de');
  });

  it('defaults to the en locale', async () => {
    await loadMenuEditorData('footer');

    expectCalledWith(loadCategoryTitleMap, [], 'en');
    expect(await getMenuForAdmin('footer')).toBe(null);
  });
});
