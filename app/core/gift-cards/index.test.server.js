// app/core/gift-cards/index.test.server.js

import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { GiftCard } from '#/libs/db/schema/index.server.js';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { fn, mockModule } from '#/test/helpers/mock.js';
import { insertRow } from '#/test/helpers/rows.js';

const logger = { info: fn(), warn: fn(), error: fn(), debug: fn() };
await mockModule('#/utils/logger.server.js', { default: logger });

const {
  buildGiftCardSearchWhere,
  getGiftCardByCode,
  getIssueGiftCardInputError,
  issueGiftCard,
  listGiftCards,
  normalizeGiftCardCode,
  parseIssueGiftCardInput,
  redeemGiftCard,
  resolveGiftCardRedemption,
} = await import('#/core/gift-cards/index.server.js');

beforeEach(resetDatabase);

/** @param {Partial<typeof GiftCard.$inferInsert>} [values] */
function insertGiftCard(values = {}) {
  return insertRow(GiftCard, {
    code: 'ABC123',
    initialBalanceCents: 500,
    balanceCents: 500,
    currency: 'USD',
    ...values,
  });
}

describe('normalizeGiftCardCode', () => {
  it('trims and uppercases codes', () => {
    expect(normalizeGiftCardCode('  save50  ')).toBe('SAVE50');
  });
});

describe('buildGiftCardSearchWhere', () => {
  it('returns empty object for blank query', () => {
    expect(buildGiftCardSearchWhere('')).toEqual({});
  });

  it('builds a normalized code filter', () => {
    const where = buildGiftCardSearchWhere('welcome');
    expect(Object.values(where.code)).toEqual(['%WELCOME%']);
  });
});

describe('parseIssueGiftCardInput', () => {
  it('normalizes form payload fields', () => {
    expect(
      parseIssueGiftCardInput({
        code: ' save50 ',
        balanceCents: '2500',
        currency: 'eur',
      })
    ).toEqual({
      code: 'SAVE50',
      balanceCents: 2500,
      currency: 'EUR',
      customerId: null,
      expiresAt: null,
    });
  });

  it('leaves code null when blank', () => {
    expect(
      parseIssueGiftCardInput({ balanceCents: 1000, code: '   ' }).code
    ).toBe(null);
  });
});

describe('getIssueGiftCardInputError', () => {
  it('accepts valid input', () => {
    expect(
      getIssueGiftCardInputError(
        parseIssueGiftCardInput({ balanceCents: 2500, currency: 'usd' })
      )
    ).toBeNull();
  });

  it('rejects non-positive balances and malformed currencies', () => {
    expect(
      getIssueGiftCardInputError(parseIssueGiftCardInput({ balanceCents: 0 }))
    ).toBe('Balance must be greater than zero.');
    expect(
      getIssueGiftCardInputError(
        parseIssueGiftCardInput({ balanceCents: 500, currency: 'EURO' })
      )
    ).toBe('Currency must be a 3-letter ISO 4217 code.');
  });

  it('requires whole units for zero-decimal currencies', () => {
    expect(
      getIssueGiftCardInputError(
        parseIssueGiftCardInput({ balanceCents: 150, currency: 'JPY' })
      )
    ).toMatch(/whole amount in JPY/);
    expect(
      getIssueGiftCardInputError(
        parseIssueGiftCardInput({ balanceCents: 100000, currency: 'JPY' })
      )
    ).toBeNull();
  });
});

describe('issueGiftCard', () => {
  it('rejects invalid amount', async () => {
    await expect(issueGiftCard({ balanceCents: 0 })).rejects.toThrow(
      'INVALID_GIFT_CARD_AMOUNT'
    );
  });

  it('rejects duplicate codes', async () => {
    await insertGiftCard({ code: 'DUPLICATE' });

    await expect(
      issueGiftCard({ code: 'duplicate', balanceCents: 1000 })
    ).rejects.toMatchObject({ code: 'GIFT_CARD_CODE_EXISTS' });
  });

  it('creates a gift card with normalized code', async () => {
    const giftCard = await issueGiftCard({
      code: 'save50',
      balanceCents: 5000,
      currency: 'usd',
    });

    expect(giftCard).toMatchObject({
      code: 'SAVE50',
      initialBalanceCents: 5000,
      balanceCents: 5000,
      currency: 'USD',
      status: 'active',
    });
    expect(await db.$count(GiftCard)).toBe(1);
  });

  it('generates a code when none is given', async () => {
    const giftCard = await issueGiftCard({ balanceCents: 1000 });

    expect(giftCard.code).toMatch(/^[0-9A-F]{12}$/);
  });

  it('logs the card without its code, which is all it takes to spend it', async () => {
    const giftCard = await issueGiftCard({ balanceCents: 1000 });

    const logged = JSON.stringify(logger.info.mock.calls.at(-1).arguments);
    expect(logged).toContain(giftCard.id);
    expect(logged).not.toContain(giftCard.code);
  });
});

describe('getGiftCardByCode', () => {
  it('normalizes code and rejects expired cards', async () => {
    await insertGiftCard({ expiresAt: new Date('2020-01-01') });

    expect(await getGiftCardByCode('abc123', 'USD')).toBeNull();
  });

  it('returns active cards with matching currency', async () => {
    const giftCard = await insertGiftCard();

    expect((await getGiftCardByCode('abc123', 'USD'))?.id).toBe(giftCard.id);
    expect(await getGiftCardByCode('abc123', 'EUR')).toBeNull();
  });
});

describe('listGiftCards', () => {
  it('applies search and pagination, newest first', async () => {
    for (let i = 1; i <= 3; i += 1) {
      await insertGiftCard({
        code: `WELCOME${i}`,
        createdAt: new Date(`2026-01-0${i}`),
      });
    }
    await insertGiftCard({ code: 'OTHER' });

    const result = await listGiftCards({ page: 2, limit: 1, q: 'welcome' });

    expect(result.total).toBe(3);
    expect(result.giftCards.map((card) => card.code)).toEqual(['WELCOME2']);
    expect(result.giftCards[0].customer).toBeNull();
  });
});

describe('resolveGiftCardRedemption', () => {
  it('caps at order total', async () => {
    await insertGiftCard({ code: 'SAVE50', balanceCents: 5000 });

    const result = await resolveGiftCardRedemption('SAVE50', 'USD', 1200);
    expect(result.amountCents).toBe(1200);
  });

  it('rejects unknown codes', async () => {
    await expect(
      resolveGiftCardRedemption('NOPE', 'USD', 1200)
    ).rejects.toThrow('GIFT_CARD_INVALID');
  });
});

describe('redeemGiftCard', () => {
  it('updates balance and creates redemption', async () => {
    const giftCard = await insertGiftCard({ balanceCents: 2000 });

    const updated = await redeemGiftCard(giftCard.id, { amountCents: 500 });

    expect(updated).toMatchObject({ balanceCents: 1500, status: 'active' });
    const redemptions = await db.query.giftCardRedemption.findMany();
    expect(redemptions).toMatchObject([
      { giftCardId: giftCard.id, amountCents: 500, orderId: null },
    ]);
  });

  it('marks the card redeemed when the balance reaches zero', async () => {
    const giftCard = await insertGiftCard({ balanceCents: 500 });

    const updated = await redeemGiftCard(giftCard.id, { amountCents: 500 });

    expect(updated).toMatchObject({ balanceCents: 0, status: 'redeemed' });
  });

  it('rejects more than the balance', async () => {
    const giftCard = await insertGiftCard({ balanceCents: 400 });

    await expect(
      redeemGiftCard(giftCard.id, { amountCents: 500 })
    ).rejects.toThrow('GIFT_CARD_INSUFFICIENT_BALANCE');
  });

  it('rejects expired cards at redemption time', async () => {
    const giftCard = await insertGiftCard({
      balanceCents: 2000,
      expiresAt: new Date('2020-01-01'),
    });

    await expect(
      redeemGiftCard(giftCard.id, { amountCents: 500 })
    ).rejects.toThrow('GIFT_CARD_INVALID');
  });
});
