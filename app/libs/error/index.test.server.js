import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { expectCalledWith, match } from '#/test/helpers/expect.js';
import { fn, mockModule } from '#/test/helpers/mock.js';

const sendErrorAlert = fn(async () => true);

await mockModule('#/utils/logger.server.js', {
  default: {
    info: fn(),
    error: fn(),
    warn: fn(),
    debug: fn(),
  },
});

await mockModule('#/libs/alerting/index.server.js', {
  sendErrorAlert,
  SEVERITY: {
    LOW: 'low',
    MEDIUM: 'medium',
    HIGH: 'high',
    CRITICAL: 'critical',
  },
});

const { handleError } = await import('#/libs/error/index.server.js');

describe('error.server handleError', () => {
  beforeEach(() => {
    sendErrorAlert.mockClear();
  });

  it('logs, alerts, and returns a data response with the resolved message', () => {
    const error = new Error('Database unavailable');
    const response = handleError(error, {
      source: 'admin.import',
      userMessage: 'Import failed',
      status: 500,
    });

    expectCalledWith(
      sendErrorAlert,
      match.objectContaining({
        message: 'Database unavailable',
        source: 'admin.import',
        severity: 'high',
        stack: error.stack,
      })
    );
    expect(response.init?.status).toBe(500);
    expect(response.data).toEqual({
      error: 'Import failed',
      success: false,
    });
  });

  it('uses an explicit message when provided', () => {
    handleError(new Error('Original'), {
      message: 'Job failed',
      source: 'queue.server',
    });

    expectCalledWith(
      sendErrorAlert,
      match.objectContaining({
        message: 'Job failed',
        source: 'queue.server',
      })
    );
  });
});
