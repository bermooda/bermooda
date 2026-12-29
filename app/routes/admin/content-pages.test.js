// The catalog content admin pages on Remix (Phase 5.4b): categories,
// collections, pages, menus and channels.

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  loadCategoryAdminTreeData: fn(),
  deleteCategoryRecursive: fn(),
  setCategorySiblingOrder: fn(),
  loadCategoryAdminSelectOptions: fn(),
  createCategoryFromAdminInput: fn(),
  loadCategoryAdminEditData: fn(),
  saveCategoryAdminForm: fn(),
  listCollections: fn(),
  getCollection: fn(),
  createCollection: fn(),
  updateCollection: fn(),
  deleteCollection: fn(),
  loadCollectionAdminEditorOptions: fn(),
  listPagesAdmin: fn(),
  loadPageEditorData: fn(),
  createPage: fn(),
  updatePage: fn(),
  deletePage: fn(),
  loadMenuEditorData: fn(),
  upsertMenu: fn(),
  loadChannelAdminIndexData: fn(),
  parseChannelAdminAction: fn(),
  updateChannel: fn(),
  setChannelPriceOverride: fn(),
  parseCreateChannelInput: fn(),
  createChannel: fn(),
  getChannel: fn(),
  parseUpdateChannelInput: fn(),
  sendErrorAlert: fn(),
};

await mockModule('#/utils/logger.server.js', {
  default: { error: fn(), warn: fn(), info: fn(), debug: fn() },
});
await mockModule(
  '#/core/channels/index.server.js',
  {
    loadChannelAdminIndexData: mocks.loadChannelAdminIndexData,
    parseChannelAdminAction: mocks.parseChannelAdminAction,
    updateChannel: mocks.updateChannel,
    setChannelPriceOverride: mocks.setChannelPriceOverride,
    parseCreateChannelInput: mocks.parseCreateChannelInput,
    createChannel: mocks.createChannel,
    getChannel: mocks.getChannel,
    parseUpdateChannelInput: mocks.parseUpdateChannelInput,
  },
  { actual: true }
);
await mockModule(
  '#/libs/alerting/index.server.js',
  {
    sendErrorAlert: mocks.sendErrorAlert,
  },
  { actual: true }
);
await mockModule(
  '#/libs/auth/admin/index.server.js',
  await (async (importOriginal) => {
    const original = await importOriginal();
    const { redirect } = await import('remix/response/redirect');
    return {
      ...original,
      adminAuthMiddleware: async (context, next) => {
        const session = await mocks.getSession();
        if (!session?.user) return redirect('/admin/login', 302);
        context.set(original.adminAuthContext, session.user);
        return next();
      },
    };
  })(() => import('#/libs/auth/admin/index.server.js'))
);
await mockModule(
  '#/core/i18n/index.server.js',
  {
    getAdminRequestLocale: fn(async () => 'en'),
    loadMessages: fn(async () => {
      const { readFile } = await import('node:fs/promises');
      const url = new URL('../../core/i18n/messages/en.json', import.meta.url);
      return JSON.parse(await readFile(url, 'utf8'));
    }),
  },
  { actual: true }
);
await mockModule(
  '#/core/catalog/admin/index.server.js',
  {
    loadCategoryAdminTreeData: mocks.loadCategoryAdminTreeData,
    deleteCategoryRecursive: mocks.deleteCategoryRecursive,
    setCategorySiblingOrder: mocks.setCategorySiblingOrder,
    loadCategoryAdminSelectOptions: mocks.loadCategoryAdminSelectOptions,
    createCategoryFromAdminInput: mocks.createCategoryFromAdminInput,
    loadCategoryAdminEditData: mocks.loadCategoryAdminEditData,
    saveCategoryAdminForm: mocks.saveCategoryAdminForm,
  },
  { actual: true }
);
await mockModule(
  '#/core/collections/index.server.js',
  {
    listCollections: mocks.listCollections,
    getCollection: mocks.getCollection,
    createCollection: mocks.createCollection,
    updateCollection: mocks.updateCollection,
    deleteCollection: mocks.deleteCollection,
    loadCollectionAdminEditorOptions: mocks.loadCollectionAdminEditorOptions,
  },
  { actual: true }
);
await mockModule(
  '#/core/content/index.server.js',
  {
    listPagesAdmin: mocks.listPagesAdmin,
    loadPageEditorData: mocks.loadPageEditorData,
    createPage: mocks.createPage,
    updatePage: mocks.updatePage,
    deletePage: mocks.deletePage,
    loadMenuEditorData: mocks.loadMenuEditorData,
    upsertMenu: mocks.upsertMenu,
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');
const { reorderCategoryTree } =
  await import('#/ui/admin/public/category-tree.jsx');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

/**
 * @param {string} path
 * @param {Record<string, string | string[]>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    for (const item of [value].flat()) body.append(name, item);
  }
  return fetchApp(path, { method: 'POST', body });
}

/** @param {string} path */
async function html(path) {
  const response = await fetchApp(path);
  expect(response.status).toBe(200);
  return response.text();
}

/**
 * The props of the first island named `name` on the page.
 *
 * @param {string} page
 * @param {string} name
 */
function islandProps(page, name) {
  const json = page.match(
    /<script type="application\/json" id="rmx-data">(.*?)<\/script>/s
  )?.[1];
  const islands = Object.values(JSON.parse(json ?? '{"h":{}}').h);
  return islands.find((island) => island.exportName === name)?.props;
}

const TREE = [
  {
    id: 'cat1',
    parentId: null,
    depth: 0,
    position: 0,
    childCount: 1,
    enTitle: 'Apparel',
  },
  {
    id: 'cat2',
    parentId: 'cat1',
    depth: 1,
    position: 0,
    childCount: 0,
    enTitle: 'Shirts',
  },
  {
    id: 'cat3',
    parentId: null,
    depth: 0,
    position: 1,
    childCount: 0,
    enTitle: '',
  },
];

beforeEach(() => {
  clearAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.loadCategoryAdminTreeData.mockResolvedValue({
    tree: TREE,
    locales: ['en', 'de'],
  });
  mocks.loadCategoryAdminSelectOptions.mockResolvedValue({
    allForSelect: [{ id: 'cat1', title: 'Apparel' }],
  });
  mocks.loadCategoryAdminEditData.mockResolvedValue({
    category: {
      id: 'cat1',
      enTitle: 'Apparel',
      translations: { en: { title: 'Apparel' }, de: { title: 'Kleidung' } },
      slugs: { en: 'apparel', de: 'kleidung' },
    },
    locales: ['en', 'de'],
    allForSelect: [],
  });
  mocks.listCollections.mockResolvedValue({
    collections: [
      {
        id: 'col1',
        handle: 'summer',
        title: 'Summer',
        collectionType: 'smart',
        _count: { products: 4 },
      },
    ],
    total: 21,
  });
  mocks.getCollection.mockResolvedValue({
    id: 'col1',
    handle: 'summer',
    title: 'Summer',
    collectionType: 'smart',
    publishedAt: null,
    rules: { match: 'any', conditions: [{ type: 'tag', value: 'sale' }] },
    productIds: ['p1'],
    updatedAt: new Date('2026-12-01T10:00:00Z'),
  });
  mocks.loadCollectionAdminEditorOptions.mockResolvedValue({
    products: [{ id: 'p1', title: 'Tee', sku: 'TEE', selected: true }],
    categories: [{ id: 'cat1', title: 'Apparel' }],
    tags: [{ id: 't1', name: 'sale' }],
  });
  mocks.listPagesAdmin.mockResolvedValue({
    pages: [
      {
        id: 'pg1',
        title: 'About us',
        slug: 'about',
        status: 'published',
        updatedAt: new Date('2026-12-01T10:00:00Z').toISOString(),
      },
    ],
    total: 1,
    publishedCount: 1,
    draftCount: 0,
    page: 1,
    totalPages: 1,
    status: 'draft',
    q: '',
  });
  mocks.loadPageEditorData.mockResolvedValue({
    page: { id: 'pg1', status: 'draft', updatedAt: '2026-12-01T10:00:00Z' },
    locales: ['en', 'de'],
    translationMap: {
      en: { title: 'About us', body: 'Hello' },
      de: { title: 'Über uns', body: 'Hallo' },
    },
    slugMap: { en: 'about', de: 'ueber-uns' },
  });
  mocks.loadMenuEditorData.mockResolvedValue({
    handle: 'footer',
    menus: [{ handle: 'main', itemCount: 2 }],
    menu: {
      title: 'Footer',
      items: [{ label: 'About', url: '/about', openInNew: false }],
    },
    menuHandles: ['main', 'footer', 'sub-header'],
    pages: [{ id: 'pg1', title: 'About us' }],
    categories: [{ id: 'cat1', title: 'Apparel' }],
  });
  mocks.loadChannelAdminIndexData.mockResolvedValue({
    channels: [
      {
        id: 'ch1',
        name: 'Web',
        handle: 'web',
        domain: null,
        currency: 'USD',
        isDefault: true,
      },
      {
        id: 'ch2',
        name: 'Wholesale',
        handle: 'b2b',
        domain: 'b2b.example.com',
        currency: 'EUR',
        isDefault: false,
      },
    ],
    total: 2,
    products: [{ variants: [{ id: 'v1', sku: 'TEE-S' }] }],
  });
  mocks.getChannel.mockResolvedValue({
    id: 'ch2',
    name: 'Wholesale',
    handle: 'b2b',
    currency: 'EUR',
    locale: 'de',
    active: true,
    isDefault: false,
  });
});

describe('the content pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of [
      '/admin/categories',
      '/admin/collections/col1',
      '/admin/pages/new',
      '/admin/menus',
      '/admin/channels',
    ]) {
      const response = await fetchApp(path);
      expect(response.status).toBe(302);
      expect(response.headers.get('Location')).toBe('/admin/login');
    }
  });
});

describe('the category pages', () => {
  it('show the tree in the reorder island, with raw label templates', async () => {
    const page = await html('/admin/categories');
    expect(page).toContain('3 categories');
    const props = islandProps(page, 'CategoryTree');
    expect(props.tree.map((node) => node.id)).toEqual(['cat1', 'cat2', 'cat3']);
    expect(props.labels.confirmDeleteWithChildrenOne).toContain('{name}');
    expect(props.labels.sortable.grip).toBe('Drag, or press Space, to reorder');
    // Server-rendered rows: indented children, links and delete forms.
    expect(page).toContain('padding-left: 40px');
    expect(page).toContain('href="/admin/categories/cat2"');
  });

  it('delete a category and go back to the list', async () => {
    const response = await post('/admin/categories', {
      intent: 'delete',
      id: 'cat1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/categories');
    expect(mocks.deleteCategoryRecursive).toHaveBeenCalledWith('cat1');
  });

  it('save a sibling order (root siblings have no parent)', async () => {
    const response = await post('/admin/categories', {
      intent: 'reorder',
      parentId: '',
      order: JSON.stringify(['cat3', 'cat1']),
    });
    expect(response.status).toBe(302);
    expect(mocks.setCategorySiblingOrder).toHaveBeenCalledWith(null, [
      'cat3',
      'cat1',
    ]);
  });

  it('answer a bad order with 400 and the list', async () => {
    const response = await post('/admin/categories', {
      intent: 'reorder',
      order: '{nope',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Categories');
    expect(mocks.setCategorySiblingOrder).not.toHaveBeenCalled();
  });

  it('move a node with its subtree among its siblings', () => {
    const next = reorderCategoryTree(TREE, null, ['cat3', 'cat1']);
    expect(next.map((node) => [node.id, node.depth])).toEqual([
      ['cat3', 0],
      ['cat1', 0],
      ['cat2', 1],
    ]);
  });

  it('create a category, or show why not', async () => {
    let response = await post('/admin/categories/new', { title: '' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Name is required.');

    response = await post('/admin/categories/new', {
      title: 'Shoes',
      slug: 'shoes',
      parentId: 'cat1',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/categories');
    expect(mocks.createCategoryFromAdminInput).toHaveBeenCalledWith({
      title: 'Shoes',
      slugValue: 'shoes',
      parentId: 'cat1',
    });
  });

  it('edit every locale, the first one shown', async () => {
    const page = await html('/admin/categories/cat1');
    expect(page).toContain('<title>Apparel — Categories</title>');
    expect(page).toMatch(/data-locale-panel="en" class="mt-6 grid /);
    expect(page).toMatch(/data-locale-panel="de" class="[^"]*\bhidden\b/);
    expect(page).toContain('value="Kleidung"');
    expect(islandProps(page, 'LocaleTabs')).toEqual({
      locales: ['en', 'de'],
      active: 'en',
      label: 'Content language',
    });

    const response = await post('/admin/categories/cat1', {
      'locales[]': ['en', 'de'],
      'title[en]': 'Clothing',
    });
    expect(response.status).toBe(302);
    expectCalledWith(mocks.saveCategoryAdminForm, 'cat1', match.any(FormData));
  });

  it('answer an unknown category with 404', async () => {
    mocks.loadCategoryAdminEditData.mockResolvedValue(null);
    const response = await fetchApp('/admin/categories/nope');
    expect(response.status).toBe(404);
  });
});

describe('the collection pages', () => {
  it('list collections with paging that keeps the search', async () => {
    const page = await html('/admin/collections?q=sum&page=2');
    expect(mocks.listCollections).toHaveBeenCalledWith({
      page: 2,
      limit: 20,
      q: 'sum',
    });
    expect(page).toContain('<title>Collections</title>');
    expect(page).toContain('data-href="/admin/collections/col1"');
    expect(page).toContain('/summer');
  });

  it('edit a smart collection: rules in the island, type badge', async () => {
    const page = await html('/admin/collections/col1');
    expect(page).toContain('<title>Summer — Collections</title>');
    const section = islandProps(page, 'CollectionItemsSection');
    expect(section.type).toBe('smart');
    expect(section.rules.conditions).toEqual([{ type: 'tag', value: 'sale' }]);
    expect(islandProps(page, 'CollectionTypeBadge').type).toBe('smart');
    // The rules builder is server-rendered with the saved condition.
    expect(page).toContain('name="ruleValue[0]" value="sale"');
    expect(mocks.loadCollectionAdminEditorOptions).toHaveBeenCalledWith(['p1']);
  });

  it('save smart rules (not products) and publish', async () => {
    const response = await post('/admin/collections/col1', {
      'handle': 'summer',
      'title': 'Summer',
      'collectionType': 'smart',
      'rulesMatch': 'all',
      'ruleType[0]': 'price_min',
      'ruleValue[0]': '1000',
      'productIds[]': 'p1',
      'published': 'on',
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Collection saved');
    const [id, input] = mocks.updateCollection.mock.calls[0].arguments;
    expect(id).toBe('col1');
    expect(input).toMatchObject({
      collectionType: 'smart',
      productIds: undefined,
      published: true,
    });
    expect(input.rules).toBeDefined();
  });

  it('show validation errors with 400, and hide unexpected ones', async () => {
    mocks.updateCollection.mockRejectedValueOnce(
      Object.assign(new Error('Handle is taken.'), {
        code: 'COLLECTION_INVALID',
      })
    );
    let response = await post('/admin/collections/col1', { handle: 'x' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Handle is taken.');

    mocks.updateCollection.mockRejectedValueOnce(new Error('db down'));
    response = await post('/admin/collections/col1', { handle: 'x' });
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain('db down');
    expect(mocks.sendErrorAlert).toHaveBeenCalled();
  });

  it('create a manual collection with its products and open it', async () => {
    mocks.createCollection.mockResolvedValue({ id: 'col9' });
    const response = await post('/admin/collections/new', {
      'handle': 'gifts',
      'title': 'Gifts',
      'collectionType': 'manual',
      'productIds[]': ['p1', 'p2'],
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/collections/col9');
    expect(mocks.createCollection.mock.calls[0].arguments[0]).toMatchObject({
      productIds: ['p1', 'p2'],
      rules: undefined,
    });
  });

  it('delete a collection', async () => {
    const response = await post('/admin/collections/col1', {
      intent: 'delete',
    });
    expect(response.headers.get('Location')).toBe('/admin/collections');
    expect(mocks.deleteCollection).toHaveBeenCalledWith('col1');
  });
});

describe('the page pages', () => {
  it('list pages with status pills that keep the search', async () => {
    const page = await html('/admin/pages?q=ab&status=draft&page=2');
    expectCalledWith(mocks.listPagesAdmin, match.any(URLSearchParams));
    expect(page).toContain('href="/admin/pages?q=ab"');
    expect(page).toContain('href="/admin/pages?q=ab&amp;status=published"');
    expect(page).toContain('data-href="/admin/pages/pg1"');
  });

  it('show one locale at a time; the others are disabled', async () => {
    const page = await html('/admin/pages/pg1');
    expect(page).toMatch(
      /<input id="title-en" name="title" type="text" class="[^"]*" value="About us"/
    );
    expect(page).toMatch(/<input id="title-de" [^>]*disabled/);
    expect(islandProps(page, 'LocaleTabs')).toEqual({
      locales: ['en', 'de'],
      active: 'en',
      exclusive: true,
      label: 'Content language',
    });
  });

  it('save a locale and show it again', async () => {
    const response = await post('/admin/pages/pg1', {
      locale: 'de',
      status: 'published',
      title: 'Über uns',
      slug: 'ueber-uns',
      body: 'Hallo',
    });
    expect(response.status).toBe(200);
    const page = await response.text();
    expect(page).toContain('Page saved');
    expectCalledWith(
      mocks.updatePage,
      'pg1',
      match.objectContaining({ locale: 'de', slug: 'ueber-uns' })
    );
    expect(islandProps(page, 'LocaleTabs').active).toBe('de');
  });

  it('show validation errors, and 404 for an unknown page', async () => {
    let response = await post('/admin/pages/pg1', {
      locale: 'en',
      slug: 'Not A Slug',
    });
    expect(response.status).toBe(400);
    expect(mocks.updatePage).not.toHaveBeenCalled();

    mocks.loadPageEditorData.mockRejectedValue(
      Object.assign(new Error('Page not found.'), { code: 'NOT_FOUND' })
    );
    response = await fetchApp('/admin/pages/nope');
    expect(response.status).toBe(404);
  });

  it('create a page and open it', async () => {
    mocks.createPage.mockResolvedValue({ id: 'pg9' });
    const response = await post('/admin/pages/new', {
      title: 'Contact',
      slug: 'contact',
    });
    expect(response.headers.get('Location')).toBe('/admin/pages/pg9');
  });

  it('delete a page', async () => {
    const response = await post('/admin/pages/pg1', { intent: 'delete' });
    expect(response.headers.get('Location')).toBe('/admin/pages');
    expect(mocks.deletePage).toHaveBeenCalledWith('pg1');
  });
});

describe('the menu page', () => {
  it('edit the chosen menu with its items in the island', async () => {
    const page = await html('/admin/menus?handle=footer');
    expect(mocks.loadMenuEditorData).toHaveBeenCalledWith('footer');
    expect(page).toContain('href="?handle=sub-header"');
    expect(islandProps(page, 'MenuItems').items).toEqual([
      { label: 'About', url: '/about', openInNew: false },
    ]);
    expect(page).toContain('name="items[0][label]" value="About"');
    expect(page).toContain('main (2)');
  });

  it('save the posted items in order', async () => {
    const response = await post('/admin/menus?handle=footer', {
      'handle': 'footer',
      'title': 'Footer',
      'itemCount': '2',
      'items[0][label]': 'Contact',
      'items[0][url]': '/contact',
      'items[0][position]': '0',
      'items[1][label]': 'About',
      'items[1][pageId]': 'pg1',
      'items[1][position]': '1',
      'items[1][openInNew]': 'on',
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Menu saved');
    const [handle, { items }] = mocks.upsertMenu.mock.calls[0].arguments;
    expect(handle).toBe('footer');
    expect(
      items.map((item) => [item.label, item.pageId, item.openInNew])
    ).toEqual([
      ['Contact', null, false],
      ['About', 'pg1', true],
    ]);
  });
});

describe('the channel pages', () => {
  it('list channels with the default badge and the price override form', async () => {
    const page = await html('/admin/channels');
    expect(page).toContain('data-href="/admin/channels/ch2"');
    expect(page).toContain('name="intent" value="set-default"');
    expect(page).toContain('<option value="v1">TEE-S</option>');
  });

  it('set the default channel, or answer 400', async () => {
    mocks.parseChannelAdminAction.mockResolvedValueOnce({
      intent: 'set-default',
      channelId: 'ch2',
    });
    let response = await post('/admin/channels', {
      intent: 'set-default',
      channelId: 'ch2',
    });
    expect(response.headers.get('Location')).toBe('/admin/channels');
    expect(mocks.updateChannel).toHaveBeenCalledWith('ch2', {
      isDefault: true,
    });

    mocks.parseChannelAdminAction.mockRejectedValueOnce(
      Object.assign(new Error('Unknown action.'), { code: 'ACTION_INVALID' })
    );
    response = await post('/admin/channels', { intent: 'x' });
    expect(response.status).toBe(400);
    expect(mocks.sendErrorAlert).not.toHaveBeenCalled();
  });

  it('create a channel, or show why not', async () => {
    mocks.parseCreateChannelInput.mockRejectedValueOnce(
      Object.assign(new Error('Name is required.'), { code: 'NAME_REQUIRED' })
    );
    let response = await post('/admin/channels/new', { name: '' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Name is required.');

    mocks.parseCreateChannelInput.mockResolvedValueOnce({ name: 'POS' });
    response = await post('/admin/channels/new', { name: 'POS' });
    expect(response.headers.get('Location')).toBe('/admin/channels');
    expect(mocks.createChannel).toHaveBeenCalledWith({ name: 'POS' });
  });

  it('edit a channel; 404 for an unknown one', async () => {
    const page = await html('/admin/channels/ch2');
    expect(page).toContain('<title>Wholesale — Channels</title>');
    expect(page).toContain('value="b2b"');

    mocks.parseUpdateChannelInput.mockResolvedValueOnce({ active: false });
    const response = await post('/admin/channels/ch2', { name: 'Wholesale' });
    expect(response.headers.get('Location')).toBe('/admin/channels');
    expect(mocks.updateChannel).toHaveBeenCalledWith('ch2', { active: false });

    mocks.getChannel.mockRejectedValue(
      Object.assign(new Error('Not found'), { code: 'CHANNEL_NOT_FOUND' })
    );
    expect((await fetchApp('/admin/channels/nope')).status).toBe(404);
  });
});
