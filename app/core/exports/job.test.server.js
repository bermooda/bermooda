// app/core/exports/job.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { ScheduledExport } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { clearAllMocks, fn, mockModule } from '#/test/helpers/mock.js';
import { insertCustomer, insertRow } from '#/test/helpers/rows.js';

const add = fn();
let processJob;

await mockModule('#/libs/queue.server.js', {
  defineQueueJob: fn((_name, options) => {
    processJob = options.process;
    return { add };
  }),
});
await mockModule('#/emails/job.server.js', { queueExportReady: fn() });

const { queueExportReady } = await import('#/emails/job.server.js');
const { queueDueScheduledExports } =
  await import('#/core/exports/job.server.js');

const insertExport = (values) =>
  insertRow(ScheduledExport, {
    label: 'Customers',
    exportType: 'customers',
    schedule: 'daily',
    ...values,
  });

describe('scheduled export job', () => {
  beforeEach(async () => {
    await resetDatabase();
    clearAllMocks();
  });

  it('queues each due export once', async () => {
    const { id } = await insertExport({ nextRunAt: new Date(0) });

    expect(await queueDueScheduledExports()).toEqual({ queued: 1 });
    expect(await queueDueScheduledExports()).toEqual({ queued: 0 });
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith({ scheduledExportId: id });
  });

  it('emails the recipient a reference to the run, not its content', async () => {
    await insertCustomer({ email: 'a@b.com' });
    const { id } = await insertExport({ recipientEmail: 'ops@example.com' });

    await processJob({ scheduledExportId: id });

    const [run] = await db.query.exportRun.findMany();
    expect(run.status).toBe('completed');
    expect(queueExportReady).toHaveBeenCalledTimes(1);
    expect(queueExportReady).toHaveBeenCalledWith({
      email: 'ops@example.com',
      label: 'Customers',
      runId: run.id,
      rowCount: 1,
    });
  });

  it('sends no email without a recipient, or when the run fails', async () => {
    const quiet = await insertExport({});
    await processJob({ scheduledExportId: quiet.id });

    const broken = await insertExport({
      recipientEmail: 'ops@example.com',
      filtersJson: '{not json',
    });
    await expect(
      processJob({ scheduledExportId: broken.id })
    ).rejects.toThrow();

    expect(queueExportReady).not.toHaveBeenCalled();
  });
});
