// GET /api/admin/v1/pages/:id — get page
// PATCH /api/admin/v1/pages/:id — update page
// DELETE /api/admin/v1/pages/:id — delete page
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
} from '#/libs/api/admin/index.server.js';
import {
  deletePage,
  loadPageEditorData,
  parseUpdatePageInput,
  updatePage,
} from '#/core/content/index.server.js';

import { routes } from '#/routes.js';

const mapPageError = createDomainErrorMapper({
  notFound: ['NOT_FOUND'],
  badRequest: ['INVALID_PAGE_STATUS', 'SLUG_INVALID', 'SLUG_RESERVED'],
});

async function show({ params }) {
  try {
    const data = await loadPageEditorData(params.id);
    return Response.json({ page: data.page });
  } catch (err) {
    return mapPageError(err);
  }
}

async function destroy({ params }) {
  try {
    await deletePage(params.id);
    return Response.json({ deleted: true });
  } catch (err) {
    return mapPageError(err);
  }
}

async function update({ request, params }) {
  const parsed = await parseJsonBody(request);
  if (parsed.error) return parsed.error;

  try {
    parseUpdatePageInput(parsed.body);
    await updatePage(params.id, parsed.body);
    const data = await loadPageEditorData(params.id);
    return Response.json({ page: data.page });
  } catch (err) {
    return mapPageError(err);
  }
}

export default createController(routes.api.admin.v1.pages.$id, {
  actions: {
    show,
    update,
    destroy,
  },
});
