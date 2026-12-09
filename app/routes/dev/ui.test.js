import { afterEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { createAppRouter } from '#/router.js';
import { stubEnv, unstubAllEnvs } from '#/test/helpers/mock.js';
import { fetchApp } from '#/test/helpers/router.js';

/** @param {Record<string, string>} fields */
function post(path, fields) {
  return fetchApp(path, {
    method: 'POST',
    body: new URLSearchParams(fields),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
}

const VALID = {
  'title.en': 'Linen shirt',
  'title.de': '',
  'title.fr': '',
  'description.en': '',
  'description.de': '',
  'description.fr': '',
  'price': '45.00',
  'status': 'active',
  'category': 'shirts',
};

describe('/dev/ui', () => {
  afterEach(() => {
    unstubAllEnvs();
  });

  it('lists the fixtures', async () => {
    const response = await fetchApp('/dev/ui');
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('href="/dev/ui/editor-form"');
    expect(html).toContain('href="/dev/ui/sortable"');
  });

  it('renders a fixture with its islands, and 404s unknown ones', async () => {
    const page = await fetchApp('/dev/ui/combobox');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(
      '/_assets/app/ui/fixtures/public/demos.jsx'
    );
    expect((await fetchApp('/dev/ui/nope')).status).toBe(404);
  });

  it('re-renders the editor form with errors and the posted values', async () => {
    const response = await post('/dev/ui/editor-form', {
      ...VALID,
      'title.en': '',
      'price': '4x',
    });
    expect(response.status).toBe(400);
    const html = await response.text();
    expect(html).toContain('Enter a title.');
    expect(html).toContain('Enter a price like 45.00.');
    expect(html).toContain('value="4x"');
  });

  it('redirects after a valid editor form post', async () => {
    const response = await post('/dev/ui/editor-form', VALID);
    expect(response.status).toBe(303);
    expect(response.headers.get('Location')).toBe('/dev/ui/editor-form?saved');
  });

  it('posts the sortable order', async () => {
    const body = new URLSearchParams([
      ['order', 'featured'],
      ['order', 'hero'],
    ]);
    const response = await fetchApp('/dev/ui/sortable', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    expect(response.headers.get('Location')).toBe(
      '/dev/ui/sortable?order=featured%2Chero'
    );
  });

  it('is not served in production', async () => {
    stubEnv('NODE_ENV', 'production');
    const router = createAppRouter({
      notFound: () => new Response('not found', { status: 404 }),
    });
    const response = await router.fetch('http://shop.test/dev/ui/buttons');
    expect(await response.text()).toBe('not found');
  });
});
