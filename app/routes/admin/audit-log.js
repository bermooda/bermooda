// /admin/audit-log: the paginated audit trail of admin mutations and system
// events, filtered by action and entity type.

import { createController } from 'remix/router';

import {
  listAuditLogs,
  parseAuditListParams,
} from '#/core/audit/index.server.js';

import { routes } from '#/routes.js';
import { AdminAuditLogPage } from '#/ui/admin/audit-log-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

export default createController(routes.admin.auditLog, {
  actions: {
    async index(context) {
      const params = parseAuditListParams(context.url.searchParams);
      const result = await listAuditLogs(params);

      return renderAdminPage(
        context,
        AdminAuditLogPage,
        {
          ...result,
          actionFilter: params.action ?? '',
          entityTypeFilter: params.entityType ?? '',
          search: context.url.search,
        },
        {
          title: 'Audit Log — Admin',
          description: 'Admin mutation and system event audit trail',
        }
      );
    },
  },
});
