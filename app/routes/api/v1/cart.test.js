import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule(
  '#/libs/api/public/index.server.js',
  {
    parseJsonBody: fn(),
  },
  { actual: true }
);
await mockModule('#/core/channels/index.server.js', {
  resolveChannelFromRequest: fn(),
});
await mockModule('#/core/cart/index.server.js', {
  createCart: fn(),
});

const { parseJsonBody } = await import('#/libs/api/public/index.server.js');
const { createCart } = await import('#/core/cart/index.server.js');
const { resolveChannelFromRequest } =
  await import('#/core/channels/index.server.js');
const { fetchApp } = await import('#/test/helpers/router.js');

describe('POST /api/v1/cart', () => {
  beforeEach(() => {
    clearAllMocks();
    resolveChannelFromRequest.mockResolvedValue({ id: 'ch_api' });
    parseJsonBody.mockResolvedValue({
      body: { currency: 'EUR' },
      error: null,
    });
    createCart.mockResolvedValue({
      id: 'cart_1',
      token: 'tok_1',
      currency: 'EUR',
      salesChannelId: 'ch_api',
    });
  });

  it('resolves channel from request and passes salesChannelId', async () => {
    const request = new Request('http://shop.example/api/v1/cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currency: 'EUR' }),
    });

    const response = await fetchApp(request);
    expect(response.status).toBe(201);
    // The router's body limit hands handlers a copy of the request.
    const [channelRequest] = resolveChannelFromRequest.mock.calls[0].arguments;
    expect(channelRequest.url).toBe(request.url);
    expect(createCart).toHaveBeenCalledWith({
      currency: 'EUR',
      customerId: undefined,
      salesChannelId: 'ch_api',
    });
  });
});
