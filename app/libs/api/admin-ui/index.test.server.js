import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';

await mockModule('#/utils/logger.server.js', {
  default: { error: fn() },
});

await mockModule('#/libs/alerting/index.server.js', {
  sendErrorAlert: fn(),
});

const { default: logger } = await import('#/utils/logger.server.js');
const { sendErrorAlert } = await import('#/libs/alerting/index.server.js');
const {
  adminFormErrorMessage,
  handleAdminActionError,
  isDomainError,
  parseAdminSearchParams,
  parseAdminUiPagination,
} = await import('#/libs/api/admin-ui/index.server.js');

describe('admin-ui helpers', () => {
  beforeEach(() => {
    clearAllMocks();
  });

  it('parseAdminUiPagination normalizes page and limit', () => {
    const params = new URLSearchParams('page=2&limit=50');
    expect(parseAdminUiPagination(params, { limit: 20 })).toEqual({
      page: 2,
      limit: 50,
    });
  });

  it('parseAdminSearchParams includes q and status', () => {
    const params = new URLSearchParams('page=1&q=alice&status=paid');
    expect(parseAdminSearchParams(params)).toEqual({
      page: 1,
      limit: 20,
      q: 'alice',
      status: 'paid',
    });
  });

  it('handleAdminActionError maps known codes', () => {
    // A unique violation as Postgres reports it (SQLSTATE 23505).
    const err = new Error('Duplicate');
    err.code = '23505';

    expect(
      handleAdminActionError(err, {
        source: 'admin.test',
        intent: 'save',
      })
    ).toEqual({
      ok: false,
      error: 'A record with that value already exists.',
      intent: 'save',
    });
    expect(logger.error).not.toHaveBeenCalled();
    expect(sendErrorAlert).not.toHaveBeenCalled();
  });

  it('handleAdminActionError logs and alerts on unknown errors', () => {
    const err = new Error('Database unavailable');

    expect(
      handleAdminActionError(err, {
        source: 'admin.test',
        userMessage: 'Something failed.',
        shape: 'error',
      })
    ).toEqual({ error: 'Something failed.' });

    expect(logger.error).toHaveBeenCalled();
    expect(sendErrorAlert).toHaveBeenCalled();
  });

  it('handleAdminActionError rethrows Response values', () => {
    const response = new Response(null, { status: 307 });

    expect(() =>
      handleAdminActionError(response, { source: 'admin.test' })
    ).toThrow((thrown) => thrown === response);
  });
  it('adminFormErrorMessage keeps domain messages and hides the rest', () => {
    const opts = { message: 'Could not save plan.', source: 'test' };
    const domain = Object.assign(new Error('Plan name is required.'), {
      code: 'PLAN_NAME_REQUIRED',
    });
    expect(adminFormErrorMessage(domain, opts)).toBe('Plan name is required.');
    expect(
      adminFormErrorMessage(
        new Error('UNIQUE constraint failed: Plan.name'),
        opts
      )
    ).toBe('A record with that value already exists.');
    expect(logger.error).not.toHaveBeenCalled();

    // A foreign key violation as Postgres reports it (SQLSTATE 23503).
    const foreignKey = Object.assign(new Error('Foreign key failed'), {
      code: '23503',
    });
    expect(adminFormErrorMessage(foreignKey, opts)).toBe(
      'Could not save plan.'
    );
    expect(adminFormErrorMessage(new Error('db down'), opts)).toBe(
      'Could not save plan.'
    );
    for (const code of [
      'ECONNREFUSED',
      'ERR_INVALID_ARG_TYPE',
      'SQLITE_BUSY',
    ]) {
      const system = Object.assign(new Error(`connect ${code}`), { code });
      expect(adminFormErrorMessage(system, opts)).toBe('Could not save plan.');
    }
    expect(logger.error).toHaveBeenCalledTimes(5);
    expect(sendErrorAlert).toHaveBeenCalledTimes(5);
  });
  it('isDomainError tells domain codes from system ones', () => {
    const coded = (code) => Object.assign(new Error('x'), { code });
    expect(isDomainError(coded('FILE_REQUIRED'))).toBe(true);
    expect(isDomainError(coded('NOT_FOUND'))).toBe(true);
    for (const code of [
      'DB_RECORD_NOT_FOUND',
      'ECONNRESET',
      'ERR_STREAM',
      'SQLITE_FULL',
    ]) {
      expect(isDomainError(coded(code)), code).toBe(false);
    }
    expect(isDomainError(new Error('db down'))).toBe(false);
    expect(isDomainError(null)).toBe(false);
  });
});
