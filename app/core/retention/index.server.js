// app/core/retention/index.server.js
// Deletes data nothing reads any more. The scheduler runs these once a day
// (`#/core/scheduler/jobs.server.js`); docs/background-jobs.md lists what goes
// and when. Orders, customers and the audit log are never touched here.
// Expired carts: `expireCarts` in `#/core/cart/index.server.js`.

import { and, eq, inArray, isNotNull, lt, ne } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import { inBatches } from '#/libs/db/batch/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  CustomerSession,
  CustomerVerification,
  ExportRun,
  Session,
  Verification,
  WebhookEvent,
} from '#/libs/db/schema/index.server.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** How long an expired session or verification code is kept. */
export const EXPIRED_AUTH_RETENTION_MS = DAY_MS;
/** How long the body of a processed payment webhook is kept. */
export const WEBHOOK_PAYLOAD_RETENTION_MS = 90 * DAY_MS;
/** How long the CSV of a scheduled export run can be downloaded. */
export const EXPORT_FILE_RETENTION_MS = 90 * DAY_MS;

/**
 * Delete the sessions and verification codes of admins and customers that
 * expired more than a day ago. Better Auth rejects them from the moment they
 * expire, but only deletes the ones somebody tries to use.
 *
 * @returns {Promise<{ count: number }>}
 */
export async function deleteExpiredAuthRows() {
  const cutoff = new Date(Date.now() - EXPIRED_AUTH_RETENTION_MS);
  let count = 0;

  for (const table of [
    Session,
    Verification,
    CustomerSession,
    CustomerVerification,
  ]) {
    count += await inBatches(async (limit) => {
      const deleted = await db
        .delete(table)
        .where(
          inArray(
            table.id,
            db
              .select({ id: table.id })
              .from(table)
              .where(lt(table.expiresAt, cutoff))
              .limit(limit)
          )
        )
        .returning({ id: table.id });
      return deleted.length;
    });
  }

  logger.info({ count }, 'Expired sessions and verification codes deleted');
  return { count };
}

/**
 * Empty the stored body of old payment webhooks: it holds the buyer's data
 * and nothing reads it after processing. The row stays, because its event id
 * is what stops a repeated delivery from being processed again. Events that
 * were never processed keep their body.
 *
 * @returns {Promise<{ count: number }>}
 */
export async function clearOldWebhookPayloads() {
  const cutoff = new Date(Date.now() - WEBHOOK_PAYLOAD_RETENTION_MS);

  const count = await inBatches(async (limit) => {
    const cleared = await db
      .update(WebhookEvent)
      .set({ payload: '' })
      .where(
        inArray(
          WebhookEvent.id,
          db
            .select({ id: WebhookEvent.id })
            .from(WebhookEvent)
            .where(
              and(
                isNotNull(WebhookEvent.processedAt),
                lt(WebhookEvent.createdAt, cutoff),
                ne(WebhookEvent.payload, '')
              )
            )
            .limit(limit)
        )
      )
      .returning({ id: WebhookEvent.id });
    return cleared.length;
  });

  logger.info({ count }, 'Old payment webhook payloads cleared');
  return { count };
}

/**
 * Drop the CSV of old export runs. The run itself (when, how many rows) stays.
 *
 * @returns {Promise<{ count: number }>}
 */
export async function clearOldExportFiles() {
  const cutoff = new Date(Date.now() - EXPORT_FILE_RETENTION_MS);

  const count = await inBatches(async (limit) => {
    const cleared = await db
      .update(ExportRun)
      .set({ fileContent: null })
      .where(
        inArray(
          ExportRun.id,
          db
            .select({ id: ExportRun.id })
            .from(ExportRun)
            .where(
              and(
                eq(ExportRun.status, 'completed'),
                lt(ExportRun.createdAt, cutoff),
                isNotNull(ExportRun.fileContent)
              )
            )
            .limit(limit)
        )
      )
      .returning({ id: ExportRun.id });
    return cleared.length;
  });

  logger.info({ count }, 'Old export files cleared');
  return { count };
}
