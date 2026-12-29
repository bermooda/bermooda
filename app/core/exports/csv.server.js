// app/core/exports/csv.server.js
// CSV helpers, validation/parse helpers, and serialize helpers for exports.

import { isValidEmail } from '#/utils/email.js';
import db from '#/libs/db/index.server.js';

export const EXPORT_TYPES = ['orders', 'products', 'customers', 'inventory'];
export const EXPORT_SCHEDULES = ['daily', 'weekly', 'monthly'];

// A spreadsheet runs a cell that starts with one of these as a formula. Some
// skip leading whitespace, and take the full-width forms for the plain ones.
const FORMULA_START = /^\s*[=+\-@＝＋－＠]|^[\t\r\n]/;
// Numbers and phone numbers (`-5`, `+1 555 123-4567`) can only add up.
const PLAIN_NUMBER = /^[+-][\d .,()-]*$/;

/**
 * Whether a spreadsheet would run `text` as a formula. Leading apostrophes are
 * looked through, so that `unescapeFormula` undoes `escapeFormula` exactly.
 *
 * @param {string} text
 * @returns {boolean}
 */
function isFormula(text) {
  const bare = text.replace(/^'+/, '');
  return FORMULA_START.test(bare) && !PLAIN_NUMBER.test(bare);
}

/**
 * Put an apostrophe before text a spreadsheet would run as a formula.
 *
 * @param {string} text
 * @returns {string}
 */
function escapeFormula(text) {
  return isFormula(text) ? `'${text}` : text;
}

/**
 * Take the apostrophe of `escapeFormula` off again.
 *
 * @param {string} text
 * @returns {string}
 */
function unescapeFormula(text) {
  return text.startsWith("'") && isFormula(text) ? text.slice(1) : text;
}

/**
 * Escape a CSV cell value. Text that starts like a formula gets a leading
 * apostrophe (`parseCsv` removes it); numbers stay as they are.
 *
 * @param {unknown} value
 * @returns {string}
 */
export function csvCell(value) {
  if (value === null || value === undefined) return '';
  const str = typeof value === 'string' ? escapeFormula(value) : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Build a CSV string from headers and rows.
 * @param {string[]} headers
 * @param {unknown[][]} rows
 * @returns {string}
 */
export function buildCsv(headers, rows) {
  const lines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) => row.map(csvCell).join(',')),
  ];
  return lines.join('\n');
}

/**
 * Split CSV text into rows of cells. A quoted cell may hold commas, doubled
 * quotes and line breaks; a quote inside an unquoted cell (`5" pot`) is text.
 *
 * @param {string} text
 * @returns {string[][]}
 */
function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch !== '"') {
        cell += ch;
      } else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else {
        inQuotes = false;
      }
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (inQuotes) {
    throw Object.assign(new Error('The CSV has a quote that is never closed'), {
      code: 'INVALID_CSV',
      status: 400,
    });
  }
  rows.push([...row, cell]);
  return rows;
}

/**
 * Parse CSV text into headers and row arrays: the reverse of `buildCsv`. A
 * byte order mark (Excel's "CSV UTF-8") and blank lines are skipped.
 *
 * @param {string} text
 * @returns {{ headers: string[], rows: string[][] }}
 */
export function parseCsv(text) {
  const [headers = [], ...rows] = parseCsvRows(text.replace(/^\uFEFF/, ''))
    .filter((row) => row.length > 1 || row[0].trim() !== '')
    .map((row) => row.map(unescapeFormula));
  return { headers: headers.map((header) => header.trim()), rows };
}

/**
 * Map a CSV row array to an object keyed by header names.
 *
 * @param {string[]} headers
 * @param {string[]} row
 * @returns {Record<string, string>}
 */
export function rowToObject(headers, row) {
  const obj = {};
  headers.forEach((header, index) => {
    obj[header] = row[index] ?? '';
  });
  return obj;
}

/**
 * Validate an export type.
 * @param {string} exportType
 */
export function validateExportType(exportType) {
  if (!EXPORT_TYPES.includes(exportType)) {
    throw Object.assign(new Error('Invalid export type'), {
      code: 'INVALID_EXPORT_TYPE',
    });
  }
}

/**
 * Validate an export schedule.
 * @param {string} schedule
 */
export function validateExportSchedule(schedule) {
  if (!EXPORT_SCHEDULES.includes(schedule)) {
    throw Object.assign(new Error('Invalid schedule'), {
      code: 'INVALID_SCHEDULE',
    });
  }
}

/**
 * Parse export download query params from URLSearchParams or a plain object.
 *
 * @param {URLSearchParams|Record<string, string|undefined|null>} [source]
 * @returns {{ runId?: string, type?: string, startDate?: string, endDate?: string }}
 */
export function parseExportDownloadParams(source = {}) {
  const get = (key) => {
    if (source instanceof URLSearchParams) {
      const value = source.get(key);
      return value === null || value === '' ? undefined : value;
    }
    const value = source[key];
    if (value === null || value === undefined || value === '') return undefined;
    return value.toString();
  };

  const runId = get('runId')?.trim();
  const type = get('type')?.trim();
  const startDate = get('startDate')?.trim();
  const endDate = get('endDate')?.trim();

  return {
    ...(runId ? { runId } : {}),
    ...(type ? { type } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
  };
}

/**
 * Parse admin/API create payload into normalized scheduled export fields.
 *
 * @param {object} input
 * @returns {{ label: string, exportType: string, schedule: string, filters: object|null, recipientEmail: string|null }}
 */
export function parseCreateScheduledExportInput(input = {}) {
  const label = input.label?.toString().trim() ?? '';
  const exportType = input.exportType?.toString().trim() ?? '';
  const schedule = input.schedule?.toString().trim() ?? '';
  const recipientEmail = input.recipientEmail?.toString().trim() || null;

  if (!label || !exportType || !schedule) {
    throw Object.assign(
      new Error('Label, export type, and schedule are required'),
      { code: 'FIELDS_REQUIRED' }
    );
  }

  validateExportType(exportType);
  validateExportSchedule(schedule);
  if (recipientEmail && !isValidEmail(recipientEmail)) {
    throw Object.assign(new Error('Invalid recipient email'), {
      code: 'INVALID_RECIPIENT_EMAIL',
    });
  }

  let filters = null;
  if (input.filters !== undefined && input.filters !== null) {
    if (typeof input.filters === 'string' && input.filters.trim()) {
      filters = JSON.parse(input.filters);
    } else if (typeof input.filters === 'object') {
      filters = input.filters;
    }
  }

  return { label, exportType, schedule, filters, recipientEmail };
}

/**
 * Serialize an export run for admin/API responses.
 *
 * @param {object} run
 * @param {{ includeFileContent?: boolean }} [opts]
 */
export function serializeExportRun(run, { includeFileContent = false } = {}) {
  const serialized = {
    id: run.id,
    scheduledExportId: run.scheduledExportId,
    exportType: run.exportType,
    status: run.status,
    rowCount: run.rowCount,
    error: run.error,
    createdAt: run.createdAt.toISOString(),
    completedAt: run.completedAt?.toISOString() ?? null,
  };

  if (includeFileContent && run.fileContent) {
    serialized.fileContent = run.fileContent;
  } else {
    serialized.hasFileContent = Boolean(run.fileContent);
  }

  return serialized;
}

/**
 * Serialize a scheduled export for admin/API responses.
 *
 * @param {object} scheduledExport
 * @param {{ includeFileContent?: boolean }} [opts]
 */
export function serializeScheduledExport(
  scheduledExport,
  { includeFileContent = false } = {}
) {
  return {
    id: scheduledExport.id,
    label: scheduledExport.label,
    exportType: scheduledExport.exportType,
    schedule: scheduledExport.schedule,
    filtersJson: scheduledExport.filtersJson,
    recipientEmail: scheduledExport.recipientEmail,
    active: scheduledExport.active,
    lastRunAt: scheduledExport.lastRunAt?.toISOString() ?? null,
    nextRunAt: scheduledExport.nextRunAt?.toISOString() ?? null,
    createdAt: scheduledExport.createdAt.toISOString(),
    updatedAt: scheduledExport.updatedAt.toISOString(),
    runs: scheduledExport.runs?.map((run) =>
      serializeExportRun(run, { includeFileContent })
    ),
  };
}

/**
 * Return export run by id.
 *
 * Lives with serialize helpers (not scheduled CRUD) so generators can resolve
 * downloads without a generators ↔ scheduled import cycle.
 *
 * @param {string} runId
 * @param {{ includeFileContent?: boolean }} [opts]
 */
export async function getExportRun(runId, { includeFileContent = false } = {}) {
  const run = await db.query.exportRun.findFirst({ where: { id: runId } });
  if (!run) {
    throw Object.assign(new Error('Export run not found'), {
      code: 'NOT_FOUND',
      status: 404,
    });
  }

  return serializeExportRun(run, { includeFileContent });
}
