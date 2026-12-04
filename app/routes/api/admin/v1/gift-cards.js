import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  jsonListResponse,
  parseAdminListPagination,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  getIssueGiftCardInputError,
  issueGiftCard,
  listGiftCards,
  parseIssueGiftCardInput,
} from '#/core/gift-cards/index.server';

import { routes } from '#/routes';

const mapGiftCardError = createDomainErrorMapper({
  conflict: ['GIFT_CARD_CODE_EXISTS'],
});

async function index({ request }) {
  const url = new URL(request.url);
  const { page, limit } = parseAdminListPagination(url.searchParams);
  const q = url.searchParams.get('q') ?? undefined;

  const { giftCards, total } = await listGiftCards({ page, limit, q });

  return jsonListResponse('giftCards', {
    items: giftCards,
    total,
    page,
    limit,
  });
}

async function create({ request }) {
  const methodError = requireMethod(request, 'POST');
  if (methodError) return methodError;

  const parsed = await parseJsonBody(request, {
    invalidMessage: 'Invalid JSON',
  });
  if (parsed.error) return parsed.error;

  const input = parseIssueGiftCardInput(parsed.body);
  const inputError = getIssueGiftCardInputError(input);
  if (inputError) {
    return Response.json({ error: inputError }, { status: 400 });
  }

  try {
    const giftCard = await issueGiftCard(input);
    return Response.json({ giftCard }, { status: 201 });
  } catch (err) {
    return mapGiftCardError(err);
  }
}

export default createController(routes.api.admin.v1.giftCards, {
  actions: {
    index,
    create,
  },
});
