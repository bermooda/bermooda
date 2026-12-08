import { describe, expect, it } from 'vitest';

import {
  isRemixAdminPage,
  REMIX_ADMIN_PAGES,
} from '#/components/admin/nav-config/remix-pages';

import { routes } from '#/routes';
import { adminLinkProps, isRemixAdminPath } from '#/ui/admin/remix-paths';

/** @param {Record<string, any>} node */
function getPatterns(node, into = []) {
  for (const value of Object.values(node)) {
    if (!value || typeof value !== 'object') continue;
    if (typeof value.method === 'string') {
      if (value.method === 'GET') into.push(String(value.pattern));
    } else {
      getPatterns(value, into);
    }
  }
  return into;
}

describe('the admin pages Remix serves', () => {
  it('are listed for the React admin, exactly as in the route map', () => {
    expect([...REMIX_ADMIN_PAGES].sort()).toEqual(
      [...new Set(getPatterns(routes.admin))].sort()
    );
  });

  it('match paths with params, queries and hashes', () => {
    expect(isRemixAdminPage('/admin/dashboard')).toBe(true);
    expect(isRemixAdminPage('/admin/reviews?status=all#top')).toBe(true);
    expect(isRemixAdminPage('/admin/marketing')).toBe(true);
    expect(isRemixAdminPage('/admin/nope')).toBe(false);
    expect(isRemixAdminPage('/admin/orders/o1')).toBe(true);
    expect(isRemixAdminPage('/admin/dashboard/extra')).toBe(false);
    expect(isRemixAdminPage('/admin/plugins/meilisearch')).toBe(true);
    expect(isRemixAdminPage('/admin/plugins/meilisearch/indexes/1')).toBe(true);
    expect(isRemixAdminPage('/admin/plugins/')).toBe(false);
    expect(isRemixAdminPath('/admin/reports')).toBe(true);
  });

  it('load the document only for pages React Router serves', () => {
    expect(adminLinkProps('/admin/nope')).toEqual({
      'data-rmx-document': '',
    });
    expect(adminLinkProps('/admin/dashboard')).toEqual({});
    expect(adminLinkProps('/admin/orders/o1')).toEqual({});
    expect(adminLinkProps('/')).toEqual({});
  });
});
