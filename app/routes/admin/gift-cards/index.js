// /admin/gift-cards: gift cards with search.

import { createController } from 'remix/router';

import { parseAdminSearchParams } from '#/libs/api/admin-ui/index.server.js';
import { listGiftCards } from '#/core/gift-cards/index.server.js';

import { routes } from '#/routes.js';
import { AdminGiftCardsPage } from '#/ui/admin/gift-cards-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

const PAGE_SIZE = 20;

export default createController(routes.admin.giftCards, {
  actions: {
    async index(context) {
      const { url } = context;
      const {
        page,
        limit: pageSize,
        q,
      } = parseAdminSearchParams(url.searchParams, { limit: PAGE_SIZE });
      const { giftCards, total } = await listGiftCards({
        page,
        limit: pageSize,
        q: q || undefined,
      });

      return renderAdminPage(context, AdminGiftCardsPage, {
        giftCards,
        total,
        page,
        totalPages: Math.ceil(total / pageSize),
        q,
        search: url.search,
      });
    },
  },
});
