// GET /api/admin/v1/channels — list sales channels
// POST /api/admin/v1/channels — create sales channel
// Requires admin-scoped API key.

import { createController } from 'remix/router';

import {
  createDomainErrorMapper,
  parseJsonBody,
  requireMethod,
} from '#/libs/api/admin/index.server';
import {
  createChannel,
  getChannel,
  listChannels,
  parseChannelListParams,
  serializeChannel,
} from '#/core/channels/index.server';

import { routes } from '#/routes';

const mapChannelError = createDomainErrorMapper({
  badRequest: [
    'NAME_REQUIRED',
    'HANDLE_REQUIRED',
    'HANDLE_INVALID',
    'CURRENCY_INVALID',
    'LOCALE_INVALID',
  ],
  conflict: ['CHANNEL_CONFLICT'],
});

async function index({ request }) {
  const url = new URL(request.url);
  const params = parseChannelListParams(url.searchParams);
  const { channels, total, page, limit } = await listChannels(params);

  return Response.json({
    channels: channels.map(serializeChannel),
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
  const body = parsed.body;

  try {
    const channel = await createChannel(body);
    const hydrated = await getChannel(channel.id);
    return Response.json(
      { channel: serializeChannel(hydrated) },
      { status: 201 }
    );
  } catch (err) {
    return mapChannelError(err);
  }
}

export default createController(routes.api.admin.v1.channels, {
  actions: {
    index,
    create,
  },
});
