// app/core/marketing/campaigns.server.js
// Marketing campaign parsers, CRUD, and send.

import { eq } from 'drizzle-orm';

import logger from '#/utils/logger.server.js';
import db from '#/libs/db/index.server.js';
import { buildPagination } from '#/libs/db/pagination/index.server.js';
import {
  CampaignDelivery,
  MarketingCampaign,
} from '#/libs/db/schema/index.server.js';
import {
  getSegment,
  resolveSegmentCustomers,
  serializeSegment,
} from '#/core/marketing/segments.server.js';
import { notFound } from '#/core/marketing/shared.server.js';
import { sendCampaignEmail } from '#/emails/index.server.jsx';

/** Relational-query options for a campaign with its segment and counts. */
const CAMPAIGN_LIST_QUERY = /** @type {const} */ ({
  with: { segment: true },
  extras: {
    deliveryCount: (campaign) =>
      db.$count(CampaignDelivery, eq(CampaignDelivery.campaignId, campaign.id)),
  },
});

/**
 * Parse admin/API create payload for a marketing campaign.
 *
 * @param {object} input
 */
export function parseCreateCampaignInput(input = {}) {
  const segmentId = input.segmentId?.toString().trim();
  const name = input.name?.toString().trim();
  const subject = input.subject?.toString().trim();
  const bodyHtml = input.bodyHtml?.toString().trim();

  if (!segmentId || !name || !subject || !bodyHtml) {
    throw Object.assign(new Error('All campaign fields are required.'), {
      code: 'CAMPAIGN_INVALID',
    });
  }

  let scheduledAt = null;
  if (input.scheduledAt) {
    const parsed =
      input.scheduledAt instanceof Date
        ? input.scheduledAt
        : new Date(input.scheduledAt);
    if (!Number.isNaN(parsed.getTime())) {
      scheduledAt = parsed;
    }
  }

  return { segmentId, name, subject, bodyHtml, scheduledAt };
}

/**
 * Insert or update a customer's delivery of a campaign.
 *
 * @param {string} campaignId
 * @param {{ id: string, email: string }} customer
 * @param {{ status: string, sentAt?: Date }} values
 */
async function recordDelivery(campaignId, customer, values) {
  await db
    .insert(CampaignDelivery)
    .values({
      campaignId,
      customerId: customer.id,
      email: customer.email,
      ...values,
    })
    .onConflictDoUpdate({
      target: [CampaignDelivery.campaignId, CampaignDelivery.customerId],
      set: values,
    });
}

function serializeCampaign({ deliveryCount, ...campaign }) {
  return {
    ...campaign,
    _count: { deliveries: Number(deliveryCount ?? 0) },
    segment: campaign.segment
      ? serializeSegment(campaign.segment)
      : campaign.segment,
  };
}

/**
 * List marketing campaigns with pagination.
 *
 * @param {{ page?: number, limit?: number }} [opts]
 */
export async function listCampaigns({ page = 1, limit = 50 } = {}) {
  const {
    page: safePage,
    limit: safeLimit,
    offset,
  } = buildPagination({
    page,
    limit,
    defaultLimit: 50,
  });

  const [campaigns, total] = await Promise.all([
    db.query.marketingCampaign.findMany({
      ...CAMPAIGN_LIST_QUERY,
      orderBy: { createdAt: 'desc' },
      offset,
      limit: safeLimit,
    }),
    db.$count(MarketingCampaign),
  ]);

  return {
    campaigns: campaigns.map(serializeCampaign),
    total,
    page: safePage,
    limit: safeLimit,
  };
}

/**
 * Get a marketing campaign by id.
 *
 * @param {string} id
 */
export async function getCampaign(id) {
  const campaign = await db.query.marketingCampaign.findFirst({
    ...CAMPAIGN_LIST_QUERY,
    where: { id },
  });
  if (!campaign) notFound('Campaign');
  return serializeCampaign(campaign);
}

export async function createCampaign(input) {
  const { segmentId, name, subject, bodyHtml, scheduledAt } =
    parseCreateCampaignInput(input);

  await getSegment(segmentId);

  const [created] = await db
    .insert(MarketingCampaign)
    .values({
      segmentId,
      name,
      subject,
      bodyHtml,
      scheduledAt: scheduledAt ?? null,
      status: scheduledAt ? 'scheduled' : 'draft',
    })
    .returning();

  return getCampaign(created.id);
}

export async function sendCampaign(campaignId) {
  const campaign = await db.query.marketingCampaign.findFirst({
    where: { id: campaignId },
    with: { segment: true },
  });
  if (!campaign) notFound('Campaign');
  if (campaign.status === 'sent') {
    throw Object.assign(new Error('Campaign already sent'), {
      code: 'CAMPAIGN_ALREADY_SENT',
    });
  }

  const customers = await resolveSegmentCustomers(campaign.segmentId);
  let sent = 0;

  for (const customer of customers) {
    const existing = await db.query.campaignDelivery.findFirst({
      where: { campaignId, customerId: customer.id },
    });
    if (existing?.status === 'sent') continue;

    try {
      await sendCampaignEmail({
        to: customer.email,
        subject: campaign.subject,
        bodyHtml: campaign.bodyHtml,
        name: customer.name ?? 'there',
      });

      await recordDelivery(campaignId, customer, {
        status: 'sent',
        sentAt: new Date(),
      });
      sent += 1;
    } catch (err) {
      logger.error(
        { err, campaignId, customerId: customer.id },
        'Campaign delivery failed'
      );
      await recordDelivery(campaignId, customer, { status: 'failed' });
    }
  }

  await db
    .update(MarketingCampaign)
    .set({ status: 'sent', sentAt: new Date() })
    .where(eq(MarketingCampaign.id, campaignId));

  logger.info({ campaignId, sent }, 'Campaign sent');
  return { sent, total: customers.length };
}
