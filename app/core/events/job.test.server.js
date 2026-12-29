import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import {
  clearAllMocks,
  fn,
  importFresh,
  mockModule,
} from '#/test/helpers/mock.js';

const jobState = {
  add: fn(),
  jobName: null,
  options: null,
  dispatchHandlers: fn(),
};

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    warn: fn(),
    error: fn(),
  },
});

await mockModule('#/libs/queue.server.js', {
  default: { id: 'queue' },
  defineQueueJob: fn((name, options) => {
    jobState.jobName = name;
    jobState.options = options;
    return { add: jobState.add };
  }),
});

await mockModule('#/core/events/handlers.server.js', {
  dispatchHandlers: jobState.dispatchHandlers,
});

describe('domain event queue job', () => {
  beforeEach(() => {
    clearAllMocks();
    jobState.add.mockReset();
    jobState.dispatchHandlers.mockReset();
    jobState.jobName = null;
    jobState.options = null;
  });

  it('registers the domain_event job', async () => {
    await importFresh('#/core/events/job.server.js');

    expect(jobState.jobName).toBe('domain_event');
  });

  it('queueEmit adds event and payload to the domain_event job', async () => {
    const { queueEmit } = await importFresh('#/core/events/job.server.js');

    queueEmit('order.created', { orderId: '1' });

    expect(jobState.add).toHaveBeenCalledWith({
      event: 'order.created',
      payload: { orderId: '1' },
    });
  });

  it('domain_event processor dispatches handlers for valid events', async () => {
    await importFresh('#/core/events/job.server.js');

    await jobState.options.process({
      event: 'order.created',
      payload: { orderId: '1' },
    });

    expect(jobState.dispatchHandlers).toHaveBeenCalledWith('order.created', {
      orderId: '1',
    });
  });

  it('domain_event job is done only when the handlers are', async () => {
    let release;
    jobState.dispatchHandlers.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      })
    );
    await importFresh('#/core/events/job.server.js');

    let done = false;
    const processed = jobState.options
      .process({ event: 'order.created', payload: {} })
      .then(() => {
        done = true;
      });
    await new Promise((resolve) => setImmediate(resolve));
    expect(done).toBe(false);

    release();
    await processed;
    expect(done).toBe(true);
  });

  it('domain_event processor skips jobs with missing event names', async () => {
    const { default: logger } = await import('#/utils/logger.server.js');
    await importFresh('#/core/events/job.server.js');

    await jobState.options.process({ payload: { orderId: '1' } });

    expect(jobState.dispatchHandlers).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      { taskData: { payload: { orderId: '1' } } },
      'domain_event job missing event name; skipping'
    );
  });
});
