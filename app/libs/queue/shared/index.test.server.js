import { afterEach, describe, it, mock } from 'node:test';

import { expect } from 'remix/assert';

import {
  __resetThrottleMap,
  createThrottledJob,
} from '#/libs/queue/shared/index.server.js';

import { fn } from '#/test/helpers/mock.js';

describe('createThrottledJob', () => {
  afterEach(() => {
    __resetThrottleMap();
    mock.timers.reset();
  });

  it('calls fn on first invocation', () => {
    const job = fn();
    const throttled = createThrottledJob(job, (value) => `key:${value}`, 1000);

    throttled('a');

    expect(job).toHaveBeenCalledTimes(1);
    expect(job).toHaveBeenCalledWith('a');
  });

  it('skips calls within the throttle window for the same key', () => {
    const job = fn();
    const throttled = createThrottledJob(job, (value) => `key:${value}`, 1000);

    throttled('a');
    throttled('a');

    expect(job).toHaveBeenCalledTimes(1);
  });

  it('allows calls after the throttle window expires', () => {
    mock.timers.enable({ apis: ['Date', 'setTimeout'] });
    const job = fn();
    const throttled = createThrottledJob(job, (value) => `key:${value}`, 1000);

    throttled('a');
    mock.timers.tick(1001);
    throttled('a');

    expect(job).toHaveBeenCalledTimes(2);
  });

  it('throttles keys independently', () => {
    const job = fn();
    const throttled = createThrottledJob(job, (value) => `key:${value}`, 1000);

    throttled('a');
    throttled('b');

    expect(job).toHaveBeenCalledTimes(2);
  });
});
