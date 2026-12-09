// app/core/marketing/abandoned-cart.server.js
// Abandoned-cart sequence parsers, CRUD, processing, and seed defaults.

import { eq } from 'drizzle-orm';

import { oneRow } from '#/libs/db/errors/index.server.js';
import db from '#/libs/db/index.server.js';
import { buildPagination } from '#/libs/db/pagination/index.server.js';
import {
  AbandonedCartSend,
  AbandonedCartSequence,
} from '#/libs/db/schema/index.server.js';
import { queueEmit } from '#/core/events/job.server.js';
import { hasMarketingConsent } from '#/core/gdpr/index.server.js';
import { notFound } from '#/core/marketing/shared.server.js';
import { queueAbandonedCart } from '#/emails/job.server.js';

export const DEFAULT_ABANDONED_CART_SEQUENCES = [
  {
    name: 'First reminder',
    stepNumber: 1,
    delayMinutes: 60,
    subject: 'You left items in your cart',
    active: true,
  },
  {
    name: 'Second reminder',
    stepNumber: 2,
    delayMinutes: 1440,
    subject: 'Still thinking it over?',
    active: true,
  },
];

/**
 * Parse admin/API create payload for an abandoned-cart sequence step.
 *
 * @param {object} input
 */
export function parseCreateAbandonedCartSequenceInput(input = {}) {
  const name = input.name?.toString().trim();
  const subject = input.subject?.toString().trim();
  const stepNumber = parseInt(String(input.stepNumber ?? '1'), 10);
  const delayMinutes = parseInt(String(input.delayMinutes ?? '60'), 10);

  if (!name || !subject) {
    throw Object.assign(new Error('Sequence name and subject are required.'), {
      code: 'SEQUENCE_INVALID',
    });
  }

  if (!Number.isFinite(stepNumber) || stepNumber < 1) {
    throw Object.assign(new Error('Step number must be at least 1.'), {
      code: 'SEQUENCE_INVALID',
    });
  }

  if (!Number.isFinite(delayMinutes) || delayMinutes < 1) {
    throw Object.assign(new Error('Delay must be at least 1 minute.'), {
      code: 'SEQUENCE_INVALID',
    });
  }

  return { name, subject, stepNumber, delayMinutes };
}

/**
 * Parse admin/API update payload for an abandoned-cart sequence step.
 *
 * @param {object} input
 */
export function parseUpdateAbandonedCartSequenceInput(input = {}) {
  const parsed = {};

  if (input.name !== undefined) {
    const name = input.name?.toString().trim();
    if (!name) {
      throw Object.assign(new Error('Sequence name is required.'), {
        code: 'SEQUENCE_INVALID',
      });
    }
    parsed.name = name;
  }

  if (input.subject !== undefined) {
    const subject = input.subject?.toString().trim();
    if (!subject) {
      throw Object.assign(new Error('Sequence subject is required.'), {
        code: 'SEQUENCE_INVALID',
      });
    }
    parsed.subject = subject;
  }

  if (input.stepNumber !== undefined) {
    const stepNumber = parseInt(String(input.stepNumber), 10);
    if (!Number.isFinite(stepNumber) || stepNumber < 1) {
      throw Object.assign(new Error('Step number must be at least 1.'), {
        code: 'SEQUENCE_INVALID',
      });
    }
    parsed.stepNumber = stepNumber;
  }

  if (input.delayMinutes !== undefined) {
    const delayMinutes = parseInt(String(input.delayMinutes), 10);
    if (!Number.isFinite(delayMinutes) || delayMinutes < 1) {
      throw Object.assign(new Error('Delay must be at least 1 minute.'), {
        code: 'SEQUENCE_INVALID',
      });
    }
    parsed.delayMinutes = delayMinutes;
  }

  if (input.active !== undefined) {
    parsed.active =
      input.active === true || input.active === 'on' || input.active === 'true';
  }

  return parsed;
}

/**
 * List abandoned-cart sequence steps with pagination.
 *
 * @param {{ page?: number, limit?: number }} [opts]
 */
export async function listAbandonedCartSequences({
  page = 1,
  limit = 50,
} = {}) {
  const {
    page: safePage,
    limit: safeLimit,
    offset,
  } = buildPagination({
    page,
    limit,
    defaultLimit: 50,
  });

  const [sequences, total] = await Promise.all([
    db.query.abandonedCartSequence.findMany({
      orderBy: { stepNumber: 'asc' },
      offset,
      limit: safeLimit,
    }),
    db.$count(AbandonedCartSequence),
  ]);

  return {
    sequences,
    total,
    page: safePage,
    limit: safeLimit,
  };
}

/**
 * Get an abandoned-cart sequence step by id.
 *
 * @param {string} id
 */
export async function getAbandonedCartSequence(id) {
  const sequence = await db.query.abandonedCartSequence.findFirst({
    where: { id },
  });
  if (!sequence) notFound('Abandoned cart sequence');
  return sequence;
}

export async function createAbandonedCartSequence(input) {
  const { name, stepNumber, delayMinutes, subject } =
    parseCreateAbandonedCartSequenceInput(input);

  const [sequence] = await db
    .insert(AbandonedCartSequence)
    .values({ name, stepNumber, delayMinutes, subject, active: true })
    .returning();
  return sequence;
}

export async function updateAbandonedCartSequence(id, input) {
  await getAbandonedCartSequence(id);
  const parsed = parseUpdateAbandonedCartSequenceInput(input);

  if (Object.keys(parsed).length === 0) {
    throw Object.assign(new Error('No valid fields to update'), {
      code: 'NO_CHANGES',
    });
  }

  return oneRow(
    await db
      .update(AbandonedCartSequence)
      .set(parsed)
      .where(eq(AbandonedCartSequence.id, id))
      .returning(),
    'Abandoned cart sequence not found'
  );
}

/**
 * Process abandoned carts and enqueue sequence emails.
 */
export async function processAbandonedCarts() {
  const sequences = await db.query.abandonedCartSequence.findMany({
    where: { active: true },
    orderBy: { stepNumber: 'asc' },
  });
  if (!sequences.length) return { processed: 0 };

  const cutoff = new Date(Date.now() - sequences[0].delayMinutes * 60 * 1000);

  const carts = await db.query.cart.findMany({
    where: {
      lockedAt: { isNull: true },
      updatedAt: { lt: cutoff },
      lines: true,
      NOT: { checkouts: { step: 'completed' } },
    },
    with: {
      lines: true,
      customer: { columns: { email: true, name: true, consentJson: true } },
      checkouts: {
        where: { step: { ne: 'completed' } },
        orderBy: { updatedAt: 'desc' },
        limit: 1,
      },
    },
    limit: 100,
  });

  let processed = 0;

  for (const cart of carts) {
    const email = cart.customer?.email ?? cart.checkouts[0]?.email ?? null;
    if (!email) continue;

    if (!hasMarketingConsent(cart.customer?.consentJson)) continue;

    for (const sequence of sequences) {
      const sequenceCutoff = new Date(
        Date.now() - sequence.delayMinutes * 60 * 1000
      );
      if (cart.updatedAt > sequenceCutoff) continue;

      const alreadySent = await db.query.abandonedCartSend.findFirst({
        where: { cartId: cart.id, sequenceId: sequence.id },
      });
      if (alreadySent) continue;

      queueEmit('cart.abandoned', {
        cartId: cart.id,
        token: cart.token,
        email,
        currency: cart.currency,
        lineCount: cart.lines.length,
        updatedAt: cart.updatedAt.toISOString(),
      });

      queueAbandonedCart({
        email,
        name: cart.customer?.name ?? 'there',
        subject: sequence.subject,
        cartUrl: `/cart`,
        lines: cart.lines.map((l) => ({
          title: l.titleSnapshot,
          quantity: l.quantity,
          priceCents: l.priceCentsSnapshot,
        })),
        currency: cart.currency,
      });

      await db.insert(AbandonedCartSend).values({
        cartId: cart.id,
        sequenceId: sequence.id,
        email,
      });
      processed += 1;
    }
  }

  return { processed };
}

/**
 * Seed default abandoned-cart sequence steps if none exist.
 */
export async function seedDefaultAbandonedCartSequences() {
  const count = await db.$count(AbandonedCartSequence);
  if (count > 0) return;

  await db
    .insert(AbandonedCartSequence)
    .values(DEFAULT_ABANDONED_CART_SEQUENCES);
}
