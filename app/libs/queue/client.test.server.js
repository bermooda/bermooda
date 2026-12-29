import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

const mockJob = {
  process: fn(),
  on: fn(),
  add: fn(),
};

const mockQueue = {
  createJob: fn(() => mockJob),
  close: fn(),
  cleanup: fn(() => ({ changes: 3 })),
};

await mockModule('@sturmfrei/litequu', {
  default: class MockQueue {
    constructor() {
      return mockQueue;
    }
  },
});

await mockModule('#/libs/error/index.server.js', {
  handleError: fn(),
});

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    warn: fn(),
    error: fn(),
  },
});

const { handleError } = await import('#/libs/error/index.server.js');

describe('defineQueueJob', () => {
  beforeEach(() => {
    clearAllMocks();
    mockJob.process.mockReset();
    mockJob.on.mockReset();
    mockQueue.createJob.mockClear();
    mockQueue.createJob.mockImplementation(() => mockJob);
  });

  it('registers process and failed handlers on the queue singleton', async () => {
    const failedHandlers = [];
    mockJob.on.mockImplementation((event, handler) => {
      if (event === 'failed') {
        failedHandlers.push(handler);
      }
    });

    const { defineQueueJob } = await import('#/libs/queue/client.server.js');
    const processFn = fn();

    const job = defineQueueJob('test_job', {
      process: processFn,
      onFailed: {
        message: 'Job failed',
        source: 'test defineQueueJob',
      },
    });

    expect(mockQueue.createJob).toHaveBeenCalledWith('test_job');
    expect(mockJob.process).toHaveBeenCalledWith(processFn);
    expectCalledWith(mockJob.on, 'failed', match.any(Function));
    expect(job).toBe(mockJob);

    const error = new Error('boom');
    await failedHandlers[0]({ error });

    expect(handleError).toHaveBeenCalledWith(error, {
      message: 'Job failed',
      source: 'test defineQueueJob',
    });
  });
});

describe('deleteCompletedJobs', () => {
  it('keeps a week of completed jobs', async () => {
    const { deleteCompletedJobs } =
      await import('#/libs/queue/client.server.js');

    expect(deleteCompletedJobs()).toEqual({ count: 3 });
    expect(mockQueue.cleanup).toHaveBeenCalledWith(168);
  });
});
