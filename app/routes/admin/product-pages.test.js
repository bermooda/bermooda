// The product admin pages on Remix (Phase 5.6a).

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule, resetAllMocks } from '#/test/helpers/mock.js';

const mocks = {
  getSession: fn(),
  loadProductsAdminIndexData: fn(),
  loadAdminProductEditorData: fn(),
  loadAdminProductEditorContext: fn(),
  persistAdminProduct: fn(),
  createBlankProduct: fn(),
  validatePrimarySlug: fn(),
  deleteProduct: fn(),
  detachMedia: fn(),
  uploadProductMedia: fn(),
  getProduct: fn(),
  listProductAttributes: fn(),
  createProductAttribute: fn(),
  deleteProductAttribute: fn(),
  listProductRelations: fn(),
  setProductRelations: fn(),
  getAdminSlotBlockComponents: fn(),
  loggerError: fn(),
};

await mockModule(
  '#/core/catalog/attributes.server.js',
  {
    listProductAttributes: mocks.listProductAttributes,
    createProductAttribute: mocks.createProductAttribute,
    deleteProductAttribute: mocks.deleteProductAttribute,
  },
  { actual: true }
);
await mockModule(
  '#/core/catalog/relations.server.js',
  {
    listProductRelations: mocks.listProductRelations,
    setProductRelations: mocks.setProductRelations,
  },
  { actual: true }
);
await mockModule('#/utils/logger.server.js', {
  default: {
    error: mocks.loggerError,
    warn: fn(),
    info: fn(),
    debug: fn(),
  },
});
await mockModule(
  '#/libs/alerting/index.server.js',
  {
    sendErrorAlert: fn(),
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
  '#/core/catalog/index.server.js',
  {
    deleteProduct: mocks.deleteProduct,
    detachMedia: mocks.detachMedia,
    uploadProductMedia: mocks.uploadProductMedia,
    getProduct: mocks.getProduct,
  },
  { actual: true }
);
await mockModule(
  '#/core/catalog/admin/index.server.js',
  {
    loadProductsAdminIndexData: mocks.loadProductsAdminIndexData,
    loadAdminProductEditorData: mocks.loadAdminProductEditorData,
  },
  { actual: true }
);
await mockModule(
  '#/core/catalog/admin-product-form.server.js',
  {
    loadAdminProductEditorContext: mocks.loadAdminProductEditorContext,
    persistAdminProduct: mocks.persistAdminProduct,
    createBlankProduct: mocks.createBlankProduct,
    validatePrimarySlug: mocks.validatePrimarySlug,
  },
  { actual: true }
);
await mockModule(
  '#/core/admin/slots/index.server.js',
  {
    getAdminSlotBlockComponents: mocks.getAdminSlotBlockComponents,
  },
  { actual: true }
);

const { fetchApp } = await import('#/test/helpers/router.js');

const ADMIN = {
  id: 'u1',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  role: 'admin',
};

/**
 * @param {string} path
 * @param {Record<string, string | Blob>} fields
 */
function post(path, fields) {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  return fetchApp(path, { method: 'POST', body });
}

/** @param {string} path */
async function html(path) {
  const response = await fetchApp(path);
  expect(response.status).toBe(200);
  return response.text();
}

const EDITOR = {
  product: {
    id: 'p1',
    publishedAt: null,
    createdAt: '2026-01-02T00:00:00.000Z',
    variants: [
      {
        id: 'v1',
        sku: 'CMP-1',
        inventoryCount: 3,
        inventoryTracked: true,
        position: 0,
        prices: { USD: { priceCents: 4200, comparePriceCents: '' } },
      },
    ],
    options: [
      {
        id: 'o1',
        name: 'Size',
        position: 0,
        values: [{ id: 'ov1', value: 'Large' }],
      },
    ],
    selectedCategoryIds: ['c2'],
    media: [
      {
        productMediaId: 'pm1',
        mediaId: 'm1',
        url: 'https://cdn.test/a.png',
        altText: '',
        position: 0,
      },
    ],
  },
  translationMap: { en: { title: 'Compiler', description: 'Fast.' } },
  slugMap: { en: 'compiler' },
};

beforeEach(() => {
  // Also drops the failures a test sets up (`mockRejectedValue`).
  resetAllMocks();
  mocks.getSession.mockResolvedValue({ user: ADMIN });
  mocks.loadProductsAdminIndexData.mockResolvedValue({
    rows: [
      {
        id: 'p1',
        idPrefix: 'p1',
        title: 'Compiler',
        slug: 'compiler',
        published: true,
        variantCount: 2,
        categories: [{ id: 'c1', title: 'Books' }],
        createdAt: '2026-01-02T00:00:00.000Z',
      },
    ],
    total: 1,
    publishedCount: 1,
    draftCount: 0,
    page: 1,
    totalPages: 1,
    q: '',
  });
  mocks.loadAdminProductEditorContext.mockResolvedValue({
    locales: ['en', 'de'],
    currencies: ['USD', 'EUR'],
    allCategories: [
      { id: 'c1', title: 'Books' },
      { id: 'c2', title: 'Tools' },
    ],
  });
  mocks.loadAdminProductEditorData.mockResolvedValue(EDITOR);
  mocks.validatePrimarySlug.mockResolvedValue({});
  mocks.createBlankProduct.mockResolvedValue({
    id: 'p9',
    defaultVariantId: 'v9',
  });
  mocks.getAdminSlotBlockComponents.mockResolvedValue([]);
  mocks.getProduct.mockResolvedValue({ id: 'p1', title: 'Compiler' });
  mocks.listProductAttributes.mockResolvedValue([
    { id: 'a1', name: 'Material', values: [{ value: 'Oak' }] },
  ]);
  mocks.listProductRelations.mockResolvedValue([{ relatedId: 'p2' }]);
});

describe('the product pages', () => {
  it('require an admin session', async () => {
    mocks.getSession.mockResolvedValue(null);
    for (const path of [
      '/admin/products',
      '/admin/products/new',
      '/admin/products/p1',
      '/admin/products/p1/merchandising',
    ]) {
      const response = await fetchApp(path);
      expect(response.status, path).toBe(302);
    }
  });

  it('list products, searching and paging', async () => {
    const page = await html('/admin/products?q=comp&page=2');
    expect(mocks.loadProductsAdminIndexData).toHaveBeenCalledWith({
      page: 2,
      limit: 20,
      q: 'comp',
    });
    expect(page).toMatch(/<tr[^>]*data-href="\/admin\/products\/p1"/);
    expect(page).toContain('Books');
    expect(page).toContain('href="/admin/products/new"');
  });
});

describe('the product editor', () => {
  it('shows every locale, the options, prices, categories and media', async () => {
    const page = await html('/admin/products/p1');
    expect(page).toContain('<title>Compiler — Products</title>');
    expect(page).toContain('name="translation[en][title]"');
    expect(page).toContain('name="translation[de][title]"');
    expect(page).toMatch(/<div[^>]*data-locale-panel="de"[^>]*class="hidden"/);
    expect(page).toMatch(/<input[^>]*id="title-en"[^>]*autofocus/);
    expect(page).toContain('name="option[o1][name]"');
    expect(page).toContain('name="price[v1][USD]"');
    expect(page).toContain('name="price[v1][EUR]"');
    expect(page).toMatch(/<input[^>]*value="c2"[^>]*checked/);
    expect(page).toContain('src="https://cdn.test/a.png"');
    // The media forms sit outside the editor form.
    expect(page).toContain('id="product-media-upload-form"');
    expect(mocks.getAdminSlotBlockComponents).toHaveBeenCalledWith(
      'product.editor',
      { product: EDITOR.product, mode: 'edit' }
    );
  });

  it('answers 404 for an unknown product', async () => {
    mocks.loadAdminProductEditorData.mockRejectedValue(
      Object.assign(new Error('No record found'), {
        code: 'DB_RECORD_NOT_FOUND',
      })
    );
    const response = await fetchApp('/admin/products/nope');
    expect(response.status).toBe(404);
    const posted = await post('/admin/products/nope', { intent: 'save' });
    expect(posted.status).toBe(404);
  });

  it('saves and says so', async () => {
    const response = await post('/admin/products/p1', {
      'intent': 'save',
      'translation[en][title]': 'Compiler 2',
    });
    expect(response.status).toBe(200);
    expect(await response.text()).toContain('Product saved.');
    expectCalledWith(mocks.persistAdminProduct, 'p1', match.any(FormData));
  });

  it('shows a failed save, logged', async () => {
    mocks.persistAdminProduct.mockRejectedValue(new Error('db down'));
    const response = await post('/admin/products/p1', { intent: 'save' });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('Could not save product.');
    expect(page).not.toContain('db down');
    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it('uploads media and shows an upload error in the media grid', async () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const ok = await post('/admin/products/p1', {
      intent: 'upload-media',
      file,
    });
    expect(ok.status).toBe(200);
    expectCalledWith(mocks.uploadProductMedia, 'p1', match.any(File));

    mocks.uploadProductMedia.mockRejectedValue(
      Object.assign(new Error('No file provided.'), { code: 'FILE_REQUIRED' })
    );
    const failed = await post('/admin/products/p1', {
      intent: 'upload-media',
      file,
    });
    expect(failed.status).toBe(400);
    const page = await failed.text();
    expect(page).toContain('No file provided.');
    expect(page).not.toContain('Product saved.');
  });

  it('keeps a storage failure internal', async () => {
    mocks.uploadProductMedia.mockRejectedValue(
      new Error('Storage PUT failed: 403 Forbidden')
    );
    const response = await post('/admin/products/p1', {
      intent: 'upload-media',
      file: new File(['x'], 'a.png', { type: 'image/png' }),
    });
    expect(response.status).toBe(400);
    const page = await response.text();
    expect(page).toContain('Upload failed.');
    expect(page).not.toContain('403 Forbidden');
    expect(mocks.loggerError).toHaveBeenCalled();
  });

  it('explains a refused file without raising an alert', async () => {
    mocks.uploadProductMedia.mockRejectedValue(
      Object.assign(new Error('internal'), { code: 'IMAGE_TOO_LARGE' })
    );
    const response = await post('/admin/products/p1', {
      intent: 'upload-media',
      file: new File(['x'], 'a.png', { type: 'image/png' }),
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('The image has too many pixels.');
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('shows why media could not be removed', async () => {
    mocks.detachMedia.mockRejectedValueOnce(new Error('db down'));
    const response = await post('/admin/products/p1', {
      intent: 'delete-media',
      mediaId: 'm1',
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Could not remove media.');
  });

  it('removes media', async () => {
    const response = await post('/admin/products/p1', {
      intent: 'delete-media',
      mediaId: 'm1',
    });
    expect(response.status).toBe(200);
    expect(mocks.detachMedia).toHaveBeenCalledWith('p1', 'm1');
  });

  it('deletes the product and goes to the list', async () => {
    const response = await post('/admin/products/p1', { intent: 'delete' });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/products');
    expect(mocks.deleteProduct).toHaveBeenCalledWith('p1');
  });

  it('refuses an unknown intent', async () => {
    const response = await post('/admin/products/p1', { intent: 'nope' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Unknown intent.');
  });
});

describe('the new product page', () => {
  it('shows a blank editor without media', async () => {
    const page = await html('/admin/products/new');
    expect(page).toContain('name="intent" value="create"');
    expect(page).toContain('name="price[new-variant-0][USD]"');
    expect(page).not.toContain('id="product-media-upload-form"');
    expect(page).not.toContain('name="intent" value="delete"');
  });

  it('creates a product and opens it', async () => {
    const response = await post('/admin/products/new', {
      'intent': 'create',
      'slug[en]': 'compiler',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/admin/products/p9');
    expectCalledWith(mocks.persistAdminProduct, 'p9', match.any(FormData), {
      variantIdMap: { 'new-variant-0': 'v9' },
    });
  });

  it('shows a slug error and creates nothing', async () => {
    mocks.validatePrimarySlug.mockResolvedValue({
      error: 'That slug is already in use.',
    });
    const response = await post('/admin/products/new', { intent: 'create' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('That slug is already in use.');
    expect(mocks.createBlankProduct).not.toHaveBeenCalled();
  });
});

describe('the merchandising page', () => {
  it('shows the attributes and related products', async () => {
    const page = await html('/admin/products/p1/merchandising');
    expect(page).toContain('<title>Merchandising — Compiler</title>');
    expect(page).toContain('Material');
    expect(page).toContain('value="p2"');
  });

  it('answers 404 for an unknown product', async () => {
    mocks.getProduct.mockResolvedValue(null);
    const response = await fetchApp('/admin/products/nope/merchandising');
    expect(response.status).toBe(404);
  });

  it('adds an attribute and comes back', async () => {
    const response = await post('/admin/products/p1/merchandising', {
      intent: 'addAttribute',
      name: 'Color',
      values: 'red, blue',
    });
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe(
      '/admin/products/p1/merchandising'
    );
    expect(mocks.createProductAttribute).toHaveBeenCalledWith('p1', {
      name: 'Color',
      values: ['red', 'blue'],
    });
  });

  it('saves the related products', async () => {
    await post('/admin/products/p1/merchandising', {
      intent: 'setRelated',
      relatedIds: 'p2, p3,',
    });
    expect(mocks.setProductRelations).toHaveBeenCalledWith('p1', 'related', [
      'p2',
      'p3',
    ]);
  });
});
