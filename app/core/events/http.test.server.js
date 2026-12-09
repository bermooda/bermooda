import { describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { jsonFromHookAbort } from '#/core/events/http.server.js';
import { HookAbortError } from '#/core/events/index.server.js';

describe('jsonFromHookAbort', () => {
  it('returns a hook veto payload', async () => {
    const err = new HookAbortError('Blocked by plugin', {
      code: 'HOOK_BLOCKED',
      pluginId: 'sample-plugin',
    });
    const response = jsonFromHookAbort(err);

    expect(response?.status).toBe(422);
    await expect(response?.json()).resolves.toEqual({
      error: 'Blocked by plugin',
      code: 'HOOK_BLOCKED',
      blockedBy: 'sample-plugin',
    });
  });

  it('returns null for non-hook errors', () => {
    const err = new Error('Regular failure');
    expect(jsonFromHookAbort(err)).toBeNull();
  });
});
