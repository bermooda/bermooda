// app/core/exports/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { ExportRun, ScheduledExport } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import {
  insertCustomer,
  insertOrder,
  insertRow,
  insertVariant,
} from '#/test/helpers/rows.js';

const {
  buildCsv,
  claimDueScheduledExports,
  csvCell,
  exportOrdersCsv,
  createScheduledExport,
  deleteScheduledExport,
  getExportRun,
  getScheduledExport,
  listScheduledExports,
  nextExportRun,
  parseCreateScheduledExportInput,
  parseCsv,
  parseExportDownloadParams,
  resolveExportDownload,
  rowToObject,
  runScheduledExport,
  validateExportType,
} = await import('#/core/exports/index.server.js');

describe('exports', () => {
  beforeEach(resetDatabase);

  it('csvCell escapes commas and quotes', () => {
    expect(csvCell('hello')).toBe('hello');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
  });

  it('buildCsv produces header + rows', () => {
    const csv = buildCsv(
      ['a', 'b'],
      [
        [1, 2],
        [3, 4],
      ]
    );
    expect(csv).toBe('a,b\n1,2\n3,4');
  });

  it('parseCsv reads headers and rows', () => {
    const parsed = parseCsv('a,b\n1,2\n"quoted,cell",3');
    expect(parsed.headers).toEqual(['a', 'b']);
    expect(parsed.rows).toEqual([
      ['1', '2'],
      ['quoted,cell', '3'],
    ]);
  });

  it('csvCell keeps text from running as a formula in a spreadsheet', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+SUM(A1)')).toBe("'+SUM(A1)");
    expect(csvCell('-2+3+cell')).toBe("'-2+3+cell");
    expect(csvCell('@name')).toBe("'@name");
    expect(csvCell('\t=1')).toBe("'\t=1");
    expect(csvCell('  =1')).toBe("'  =1");
    expect(csvCell('\r=1')).toBe(`"'\r=1"`);
    expect(csvCell('=A1,"x"')).toBe(`"'=A1,""x"""`);
    expect(csvCell('＝1+1')).toBe("'＝1+1");
  });

  it('csvCell leaves numbers, phone numbers and ordinary text alone', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('-12.50')).toBe('-12.50');
    expect(csvCell('+1 (555) 123-4567')).toBe('+1 (555) 123-4567');
    expect(csvCell("O'Neill")).toBe("O'Neill");
    expect(csvCell('a=b')).toBe('a=b');
    expect(csvCell(false)).toBe('false');
  });

  it('parseCsv reads quoted line breaks, CRLF, a BOM and blank lines', () => {
    const parsed = parseCsv(
      '\uFEFFtitle,sku\r\n"Two\r\nlines, ""quoted""",A\r\n\r\n5" pot, "B"\r\nLast,\r\n'
    );
    expect(parsed.headers).toEqual(['title', 'sku']);
    expect(parsed.rows).toEqual([
      ['Two\r\nlines, "quoted"', 'A'],
      ['5" pot', 'B'],
      ['Last', ''],
    ]);
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
  });

  it('parseCsv rejects a quote that is never closed', () => {
    expect(() => parseCsv('title,sku\n"Lamp,A\nChair,B')).toThrow(
      /never closed/
    );
  });

  it('parseCsv gives back what buildCsv wrote', () => {
    const row = [
      '=1+1',
      "'=1+1",
      "''@x",
      "'quoted'",
      "'-5",
      '-5',
      '+15551234',
      '- on sale -',
      '\tx',
      'line\none, "two"',
      ' padded ',
      '',
    ];
    const headers = row.map((_, index) => `h${index}`);

    const parsed = parseCsv(buildCsv(headers, [row, row]));

    expect(parsed).toEqual({ headers, rows: [row, row] });
  });

  it('rowToObject maps headers to row values', () => {
    expect(rowToObject(['email', 'name'], ['a@b.com', 'Ada'])).toEqual({
      email: 'a@b.com',
      name: 'Ada',
    });
  });

  it('validateExportType rejects unknown types', () => {
    expect(() => validateExportType('orders')).not.toThrow();
    expect(() => validateExportType('unknown')).toThrow(/Invalid export type/);
  });

  it('parseExportDownloadParams reads query params', () => {
    const params = new URLSearchParams('type=orders&startDate=2026-01-01');
    expect(parseExportDownloadParams(params)).toEqual({
      type: 'orders',
      startDate: '2026-01-01',
    });
  });

  it('parseCreateScheduledExportInput validates required fields', () => {
    expect(() =>
      parseCreateScheduledExportInput({
        label: 'Daily orders',
        exportType: 'orders',
        schedule: 'daily',
      })
    ).not.toThrow();

    expect(() =>
      parseCreateScheduledExportInput({ label: 'Missing fields' })
    ).toThrow(/required/i);
  });

  it('exportOrdersCsv returns order rows in the range', async () => {
    await insertOrder({
      orderNumber: '1001',
      email: 'buyer@test.com',
      status: 'paid',
      paymentProvider: 'stripe',
      totalCents: 2600,
      createdAt: new Date('2026-01-15'),
    });
    await insertOrder({
      orderNumber: '999',
      createdAt: new Date('2025-12-15'),
    });

    const { csv, rowCount } = await exportOrdersCsv({
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });

    expect(rowCount).toBe(1);
    const [header, row] = csv.split('\n');
    expect(header).toBe(
      'order_number,email,status,currency,subtotal_cents,shipping_cents,tax_cents,discount_cents,total_cents,payment_provider,created_at'
    );
    expect(row).toBe(
      '1001,buyer@test.com,paid,USD,1000,0,0,0,2600,stripe,2026-01-15T00:00:00.000Z'
    );
  });

  it('resolveExportDownload exports products by product, then variant position', async () => {
    const first = await insertVariant({ sku: 'B', position: 1 });
    const second = await insertVariant({
      sku: 'A',
      position: 0,
      productId: first.productId,
    });

    const result = await resolveExportDownload({ type: 'products' });

    const rows = result.csv.split('\n').slice(1);
    expect(rows.map((row) => row.split(',')[3])).toEqual(['A', 'B']);
    expect(rows[0].startsWith(`${second.id},`)).toBe(true);
  });

  it('createScheduledExport stores a scheduled export', async () => {
    const created = await createScheduledExport({
      label: 'Daily orders',
      exportType: 'orders',
      schedule: 'daily',
    });

    expect(created).toMatchObject({
      label: 'Daily orders',
      exportType: 'orders',
      schedule: 'daily',
      active: true,
    });
    expect(await db.$count(ScheduledExport)).toBe(1);
  });

  it('listScheduledExports returns paginated scheduled exports with recent runs', async () => {
    const created = await createScheduledExport({
      label: 'Daily orders',
      exportType: 'orders',
      schedule: 'daily',
    });
    for (let day = 1; day <= 4; day += 1) {
      await insertRow(ExportRun, {
        scheduledExportId: created.id,
        exportType: 'orders',
        createdAt: new Date(`2026-01-0${day}T00:00:00.000Z`),
      });
    }

    const result = await listScheduledExports({ page: 1, limit: 50 });

    expect(result.total).toBe(1);
    expect(result.scheduledExports).toHaveLength(1);
    expect(result.scheduledExports[0].label).toBe('Daily orders');
    const newestThree = [
      '2026-01-04T00:00:00.000Z',
      '2026-01-03T00:00:00.000Z',
      '2026-01-02T00:00:00.000Z',
    ];
    expect(result.scheduledExports[0].runs.map((run) => run.createdAt)).toEqual(
      newestThree
    );

    const one = await getScheduledExport(created.id);
    expect(one.label).toBe('Daily orders');
    expect(one.runs.map((run) => run.createdAt)).toEqual(newestThree);
  });

  it('getScheduledExport throws when missing', async () => {
    await expect(getScheduledExport('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('deleteScheduledExport deletes, and throws when missing', async () => {
    const created = await createScheduledExport({
      label: 'Daily orders',
      exportType: 'orders',
      schedule: 'daily',
    });

    await expect(deleteScheduledExport(created.id)).resolves.toEqual({
      deleted: true,
    });
    await expect(deleteScheduledExport(created.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('getExportRun throws when missing', async () => {
    await expect(getExportRun('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('resolveExportDownload returns immediate export CSV', async () => {
    const result = await resolveExportDownload({
      type: 'orders',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
    });

    expect(result.csv).toContain('order_number');
    expect(result.filename).toMatch(/^orders-export-/);
    expect(result.rowCount).toBe(0);
  });

  it('resolveExportDownload returns stored run CSV', async () => {
    const run = await insertRow(ExportRun, {
      exportType: 'customers',
      status: 'completed',
      rowCount: 1,
      fileContent: 'id,email\n1,a@b.com',
      completedAt: new Date('2026-01-01'),
    });

    const result = await resolveExportDownload({ runId: run.id });

    expect(result.csv).toContain('a@b.com');
    expect(result.filename).toBe(`customers-export-${run.id}.csv`);
  });

  it('runScheduledExport stores completed CSV and marks the schedule run', async () => {
    const scheduled = await createScheduledExport({
      label: 'Customers',
      exportType: 'customers',
      schedule: 'daily',
    });
    await insertCustomer({ email: 'a@b.com', name: 'A' });
    await insertCustomer({ email: 'gone@b.com', erasedAt: new Date() });

    const result = await runScheduledExport(scheduled.id);

    expect(result.rowCount).toBe(1);
    const run = await db.query.exportRun.findFirst({
      where: { id: result.runId },
    });
    expect(run).toMatchObject({
      scheduledExportId: scheduled.id,
      status: 'completed',
      rowCount: 1,
    });
    expect(run?.fileContent).toContain('a@b.com');
    expect(run?.fileContent).not.toContain('gone@b.com');
    const after = await db.query.scheduledExport.findFirst({
      where: { id: scheduled.id },
    });
    expect(after?.lastRunAt).toBeInstanceOf(Date);
  });

  it('runScheduledExport records a failed run', async () => {
    const scheduled = await insertRow(ScheduledExport, {
      label: 'Broken',
      exportType: 'orders',
      schedule: 'daily',
      filtersJson: '{not json',
    });

    await expect(runScheduledExport(scheduled.id)).rejects.toThrow();

    const [run] = await db.query.exportRun.findMany();
    expect(run).toMatchObject({ status: 'failed' });
    expect(run.error).toBeTruthy();
  });

  it('rejects a recipient that is no email address', () => {
    expect(() =>
      parseCreateScheduledExportInput({
        label: 'Orders',
        exportType: 'orders',
        schedule: 'daily',
        recipientEmail: 'ops',
      })
    ).toThrow('Invalid recipient email');
  });

  describe('nextExportRun', () => {
    const next = (schedule, start, after) =>
      nextExportRun(schedule, new Date(start), new Date(after)).toISOString();

    it('counts whole days and weeks from the start', () => {
      const start = '2026-03-02T08:30:00.000Z';
      expect(next('daily', start, start)).toBe('2026-03-03T08:30:00.000Z');
      expect(next('daily', start, '2026-03-05T08:29:59.999Z')).toBe(
        '2026-03-05T08:30:00.000Z'
      );
      expect(next('daily', start, '2026-03-05T08:30:00.000Z')).toBe(
        '2026-03-06T08:30:00.000Z'
      );
      expect(next('weekly', start, start)).toBe('2026-03-09T08:30:00.000Z');
      expect(next('weekly', start, '2026-03-20T00:00:00.000Z')).toBe(
        '2026-03-23T08:30:00.000Z'
      );
    });

    it('keeps the day of the month, or takes the last one', () => {
      const start = '2026-01-31T10:00:00.000Z';
      expect(next('monthly', start, start)).toBe('2026-02-28T10:00:00.000Z');
      expect(next('monthly', start, '2026-02-28T10:00:00.000Z')).toBe(
        '2026-03-31T10:00:00.000Z'
      );
      expect(next('monthly', start, '2027-12-31T11:00:00.000Z')).toBe(
        '2028-01-31T10:00:00.000Z'
      );
      expect(next('monthly', start, '2028-02-01T00:00:00.000Z')).toBe(
        '2028-02-29T10:00:00.000Z'
      );
    });
  });

  describe('claimDueScheduledExports', () => {
    const HOUR = 60 * 60 * 1000;
    const insertExport = (values) =>
      insertRow(ScheduledExport, {
        label: 'Orders',
        exportType: 'orders',
        schedule: 'daily',
        ...values,
      });

    it('claims the active exports whose time has come', async () => {
      const now = new Date();
      const past = new Date(now.getTime() - HOUR);
      const due = await insertExport({ nextRunAt: past });
      const beforeScheduler = await insertExport({ nextRunAt: null });
      await insertExport({ nextRunAt: new Date(now.getTime() + HOUR) });
      await insertExport({ nextRunAt: past, active: false });

      expect((await claimDueScheduledExports(now)).sort()).toEqual(
        [due.id, beforeScheduler.id].sort()
      );
      expect(await claimDueScheduledExports(now)).toEqual([]);
    });

    it('runs a new export after one period, not at once', async () => {
      const created = await createScheduledExport({
        label: 'Orders',
        exportType: 'orders',
        schedule: 'weekly',
      });

      expect(await claimDueScheduledExports()).toEqual([]);
      const week = 7 * 24 * HOUR;
      expect(new Date(created.nextRunAt) - new Date(created.createdAt)).toBe(
        week
      );
      expect(
        await claimDueScheduledExports(new Date(Date.now() + week))
      ).toEqual([created.id]);
    });

    it('catches up once and returns to the schedule', async () => {
      const createdAt = new Date('2026-03-01T06:00:00.000Z');
      const { id } = await insertExport({
        createdAt,
        nextRunAt: new Date('2026-03-02T06:00:00.000Z'),
      });

      const now = new Date('2026-03-09T12:00:00.000Z');
      expect(await claimDueScheduledExports(now)).toEqual([id]);
      const { nextRunAt } = await getScheduledExport(id);
      expect(nextRunAt).toBe('2026-03-10T06:00:00.000Z');
    });

    it('gives a due export to one of several processes', async () => {
      const { id } = await insertExport({ nextRunAt: new Date(0) });

      const claims = await Promise.all(
        Array.from({ length: 5 }, () => claimDueScheduledExports())
      );
      expect(claims.flat()).toEqual([id]);
    });
  });
});
