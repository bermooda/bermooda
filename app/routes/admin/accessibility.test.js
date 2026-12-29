// What every admin page owes keyboard and screen reader users, checked on the
// server-rendered HTML of each page: a title, one <main> and one <h1>, a skip
// link, a name for every control, and ids that exist and are unique.

import { before, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { Translation } from '#/libs/db/schema/index.server.js';

import { routes } from '#/routes.js';
import { resetDatabase } from '#/test/helpers/db.js';
import { expectEqual } from '#/test/helpers/expect.js';
import { parse } from '#/test/helpers/html-tree.js';
import { mockModule } from '#/test/helpers/mock.js';
import {
  insertCustomer,
  insertOrder,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

const actual = await import('#/libs/auth/admin/index.server.js');
await mockModule('#/libs/auth/admin/index.server.js', {
  ...actual,
  adminAuthMiddleware: async (context, next) => {
    context.set(actual.adminAuthContext, {
      id: 'admin1',
      name: 'Ada',
      email: 'ada@example.com',
      role: 'admin',
      twoFactorEnabled: false,
    });
    return next();
  },
});

const { fetchApp } = await import('#/test/helpers/router.js');

/** URLs of the group that are no signed-in page (or a download). */
const NOT_PAGES = new Set([
  routes.admin.index,
  routes.admin.login.index,
  routes.admin.forgotPassword.index,
  routes.admin.resetPassword.index,
  routes.admin.verify2fa.index,
  routes.admin.logout.index,
  routes.admin.reports.export.index,
]);

/**
 * The GET URLs without params in a route map.
 *
 * @param {object} node
 * @returns {string[]}
 */
function staticUrls(node) {
  return Object.values(node).flatMap((value) => {
    if (!value || typeof value !== 'object' || NOT_PAGES.has(value)) return [];
    if (!('pattern' in value)) return staticUrls(value);
    const pattern = String(value.pattern);
    return value.method === 'GET' && !/[:*]/.test(pattern) ? [pattern] : [];
  });
}

/** @typedef {{ name: string, attrs: Record<string, string>, parents: Element[], text: string }} Element */

/**
 * The elements of a page in document order.
 *
 * @param {string} html
 * @returns {Element[]}
 */
function elements(html) {
  /** @type {Element[]} */
  const all = [];
  // Text, and the `alt` of images, as in an accessible name.
  const text = (node) => {
    if (node.type === 'text') return node.data;
    if (node.type !== 'element') return '';
    if (node.name === 'img') return Object.fromEntries(node.attributes).alt;
    return node.children.map(text).join('');
  };
  const walk = (node, parents) => {
    if (node.type !== 'element') return;
    const element = {
      name: node.name,
      attrs: Object.fromEntries(node.attributes),
      parents,
      text: text(node).trim(),
    };
    all.push(element);
    for (const child of node.children) walk(child, [...parents, element]);
  };
  for (const child of parse(html).root.children) walk(child, []);
  return all;
}

/**
 * The accessibility problems of a page.
 *
 * @param {string} html
 */
function problems(html) {
  const all = elements(html);
  const named = (name) => all.filter((element) => element.name === name);
  const found = [];

  if (!named('title')[0]?.text) found.push('no title');
  if (!named('html')[0].attrs.lang) found.push('no lang');
  const headings = named('h1').length;
  if (headings !== 1) found.push(`${headings} <h1>`);
  const mains = named('main');
  if (mains.length !== 1) found.push(`${mains.length} <main>`);

  const ids = all.map((element) => element.attrs.id).filter(Boolean);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) {
    found.push(`duplicate id ${id}`);
  }
  for (const { name, attrs } of all) {
    const references = [
      attrs['aria-labelledby'],
      attrs['aria-describedby'],
      name === 'label' ? attrs.for : '',
    ];
    for (const id of references.join(' ').split(/\s+/)) {
      if (id && !ids.includes(id)) found.push(`<${name}> refers to #${id}`);
    }
  }

  const labels = new Set(named('label').map((label) => label.attrs.for));
  for (const { name, attrs, parents, text } of all) {
    const hasName =
      attrs['aria-label'] || attrs['aria-labelledby'] || attrs.title;
    if (['input', 'select', 'textarea'].includes(name)) {
      const labelled =
        labels.has(attrs.id) || parents.some((el) => el.name === 'label');
      const hidden = attrs.type === 'hidden' || 'hidden' in attrs;
      if (!hidden && !hasName && !labelled) {
        found.push(`<${name} name="${attrs.name}"> has no label`);
      }
    }
    if (['a', 'button'].includes(name) && !hasName && !text) {
      found.push(`<${name}> has no name`);
    }
    if (attrs.role === 'tablist' && !hasName) found.push('unnamed tab list');
    // A role on the row takes it out of the table.
    if (name === 'tr' && attrs.role) found.push(`<tr role="${attrs.role}">`);
  }
  return found;
}

describe('every admin page', () => {
  const urls = staticUrls(routes.admin);

  before(async () => {
    await resetDatabase();
    const customer = await insertCustomer({ name: 'Grace' });
    const order = await insertOrder({ customerId: customer.id });
    const variant = await insertVariant({ sku: 'HAT' });
    await insertRow(Translation, {
      entityType: 'product',
      entityId: variant.productId,
      locale: 'en',
      field: 'title',
      value: 'Hat',
    });
    urls.push(
      `/admin/customers/${customer.id}`,
      `/admin/orders/${order.id}`,
      `/admin/products/${variant.productId}`
    );
  });

  it('has a title, landmarks, one heading and named controls', async () => {
    const report = {};
    let pages = 0;
    for (const url of urls) {
      const response = await fetchApp(url);
      if (!response.headers.get('Content-Type')?.includes('text/html')) {
        continue;
      }
      pages += 1;
      const found = problems(await response.text());
      if (response.status !== 200) found.push(`status ${response.status}`);
      if (found.length > 0) report[url] = found;
    }
    expectEqual(report, {});
    expect(pages).toBeGreaterThan(50);
  });

  it('starts with a link to the main content', async () => {
    const all = elements(await (await fetchApp('/admin/orders')).text());
    const link = all.find(({ name }) => name === 'a' || name === 'button');
    expect(link?.attrs.href).toBe('#main-content');
    const main = all.find(({ name }) => name === 'main');
    expect(main?.attrs.id).toBe('main-content');
    expect(main?.attrs.tabindex).toBe('-1');
    expect(
      all.some(
        ({ attrs }) =>
          attrs.id === 'page-announcer' && attrs['aria-live'] === 'polite'
      )
    ).toBe(true);
  });

  it('names a page after what it shows', async () => {
    const title = async (url) =>
      /<title>([^<]*)<\/title>/.exec(await (await fetchApp(url)).text())?.[1];
    const product = urls.find((url) => /products\/(?!new)/.test(url));
    expect(await title(product)).toBe('Hat — Products');
    expect(await title('/admin/gift-cards')).toMatch(/^Gift cards/);
  });
});

describe('the signed-out admin pages', () => {
  it('have a title, one <main>, one heading and labelled fields', async () => {
    for (const url of ['/admin', '/admin/forgot-password']) {
      expectEqual(problems(await (await fetchApp(url)).text()), []);
    }
  });
});
