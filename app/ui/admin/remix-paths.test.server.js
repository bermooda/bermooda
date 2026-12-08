import { describe, expect, it } from 'vitest';

import { adminLinkProps, isRemixAdminPath } from '#/ui/admin/remix-paths';

describe('the admin pages Remix serves', () => {
  it('match paths with params, queries and hashes', () => {
    expect(isRemixAdminPath('/admin/dashboard')).toBe(true);
    expect(isRemixAdminPath('/admin/reviews?status=all#top')).toBe(true);
    expect(isRemixAdminPath('/admin/marketing')).toBe(true);
    expect(isRemixAdminPath('/admin/orders/o1')).toBe(true);
    expect(isRemixAdminPath('/admin/dashboard/extra')).toBe(false);
    expect(isRemixAdminPath('/admin/plugins/meilisearch')).toBe(true);
    expect(isRemixAdminPath('/admin/plugins/meilisearch/indexes/1')).toBe(true);
    expect(isRemixAdminPath('/admin/plugins/')).toBe(false);
    expect(isRemixAdminPath('/admin/reports')).toBe(true);
  });

  it('load the document only for other admin URLs', () => {
    expect(adminLinkProps('/admin/nope')).toEqual({ 'data-rmx-document': '' });
    expect(adminLinkProps('/admin/marketing/segments/new')).toEqual({});
    expect(adminLinkProps('/admin/dashboard')).toEqual({});
    expect(adminLinkProps('/admin/orders/o1')).toEqual({});
    expect(adminLinkProps('/')).toEqual({});
  });
});
