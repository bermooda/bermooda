import { beforeEach, describe, it } from 'node:test';

import { expect } from 'remix/assert';

import { db, resetDatabase } from '#/test/helpers/db.js';
import { insertCustomer, insertVariant } from '#/test/helpers/rows.js';

const {
  addCompanyMember,
  buildCompanyWhere,
  buildQuoteWhere,
  createCompany,
  createQuote,
  getCompany,
  getQuote,
  listCompanies,
  listQuotes,
  parseAddCompanyMemberInput,
  parseCompanyListParams,
  parseCreateCompanyInput,
  parseCreateQuoteInput,
  parseQuoteListParams,
  parseUpdateQuoteStatusInput,
  sendQuote,
  serializeCompany,
  serializeQuote,
} = await import('#/core/b2b/index.server.js');

describe('b2b core', () => {
  beforeEach(resetDatabase);

  it('parseCreateCompanyInput requires name', () => {
    expect(() => parseCreateCompanyInput({})).toThrow(
      /Company name is required/
    );
  });

  it('parseQuoteListParams rejects invalid status', () => {
    expect(() => parseQuoteListParams({ status: 'bogus' })).toThrow(
      /Invalid quote status filter/
    );
  });

  it('buildCompanyWhere applies search and active filters', () => {
    const where = buildCompanyWhere({ q: 'acme', active: true });
    expect(where.active).toBe(true);
    expect(where.OR).toHaveLength(2);
  });

  it('buildQuoteWhere applies quote filters', () => {
    expect(buildQuoteWhere({ companyId: 'co_1', status: 'draft' })).toEqual({
      companyId: 'co_1',
      status: 'draft',
    });
  });

  it('serializeCompany includes counts', () => {
    const serialized = serializeCompany({
      id: 'co_1',
      name: 'Acme',
      taxId: null,
      netTermsDays: 30,
      active: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
      _count: { members: 2, quotes: 1 },
    });

    expect(serialized.memberCount).toBe(2);
    expect(serialized.quoteCount).toBe(1);
  });

  it('createCompany persists company data', async () => {
    const company = await createCompany({ name: 'Acme', netTermsDays: 30 });

    expect(company).toMatchObject({ name: 'Acme', netTermsDays: 30 });
    expect(await db.query.company.findMany()).toHaveLength(1);
  });

  it('listCompanies returns paginated payload with counts', async () => {
    const acme = await createCompany({ name: 'Acme' });
    await createCompany({ name: 'Beta' });
    await addCompanyMember({
      companyId: acme.id,
      customerId: (await insertCustomer()).id,
    });

    const result = await listCompanies(parseCompanyListParams({ page: '1' }));
    const search = await listCompanies({ page: 1, limit: 10, q: 'bet' });

    expect(result.total).toBe(2);
    expect(result.page).toBe(1);
    expect(result.companies[0]).toMatchObject({
      name: 'Acme',
      memberCount: 1,
      quoteCount: 0,
    });
    expect(search.companies.map((c) => c.name)).toEqual(['Beta']);
  });

  it('getCompany throws when missing', async () => {
    await expect(getCompany('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('addCompanyMember adds a customer once', async () => {
    const company = await createCompany({ name: 'Acme' });
    const customer = await insertCustomer({ email: 'buyer@example.com' });

    expect(() =>
      parseAddCompanyMemberInput({
        companyId: company.id,
        customerId: customer.id,
      })
    ).not.toThrow();
    const member = await addCompanyMember({
      companyId: company.id,
      customerId: customer.id,
    });

    expect(member.customer).toMatchObject({
      id: customer.id,
      email: 'buyer@example.com',
    });
    await expect(
      addCompanyMember({ companyId: company.id, customerId: customer.id })
    ).rejects.toMatchObject({ code: 'MEMBER_EXISTS' });
    await expect(
      addCompanyMember({ companyId: company.id, customerId: 'missing' })
    ).rejects.toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });
    expect((await getCompany(company.id)).members).toHaveLength(1);
  });

  it('createQuote creates lines and totals', async () => {
    const company = await createCompany({ name: 'Acme', netTermsDays: 30 });
    const variant = await insertVariant({ sku: 'SKU-1' });

    const quote = await createQuote(
      parseCreateQuoteInput({
        companyId: company.id,
        lines: [{ variantId: variant.id, quantity: 2, priceCents: 1000 }],
      })
    );

    expect(quote).toMatchObject({
      status: 'draft',
      subtotalCents: 2000,
      totalCents: 2000,
      company: { id: company.id, netTermsDays: 30 },
    });
    expect(quote.lines).toMatchObject([
      { variantId: variant.id, quantity: 2, priceCents: 1000 },
    ]);
    const [line] = await db.query.quoteLine.findMany();
    expect(line.titleSnapshot).toBe('SKU-1');
    const detail = await getCompany(company.id);
    expect(detail.quotes).toHaveLength(1);
    expect(detail.quoteCount).toBe(1);
  });

  it('createQuote rejects unknown companies, customers and variants', async () => {
    const company = await createCompany({ name: 'Acme' });
    const lines = [{ variantId: 'missing', quantity: 1, priceCents: 100 }];

    await expect(
      createQuote(parseCreateQuoteInput({ companyId: 'missing', lines }))
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      createQuote(
        parseCreateQuoteInput({
          companyId: company.id,
          customerId: 'missing',
          lines,
        })
      )
    ).rejects.toMatchObject({ code: 'CUSTOMER_NOT_FOUND' });
    await expect(
      createQuote(parseCreateQuoteInput({ companyId: company.id, lines }))
    ).rejects.toMatchObject({ code: 'VARIANT_NOT_FOUND' });
  });

  it('listQuotes returns serialized quotes with line counts', async () => {
    const company = await createCompany({ name: 'Acme' });
    const variant = await insertVariant();
    await createQuote(
      parseCreateQuoteInput({
        companyId: company.id,
        lines: [{ variantId: variant.id, quantity: 1, priceCents: 1000 }],
      })
    );

    const result = await listQuotes();

    expect(result.total).toBe(1);
    expect(result.quotes[0].formattedTotal).toContain('10.00');
    expect(result.quotes[0].lineCount).toBe(1);
    expect(result.quotes[0].company).toMatchObject({ name: 'Acme' });
  });

  it('getQuote throws when missing', async () => {
    await expect(getQuote('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('sendQuote updates status to sent', async () => {
    const company = await createCompany({ name: 'Acme' });
    const variant = await insertVariant();
    const created = await createQuote(
      parseCreateQuoteInput({
        companyId: company.id,
        lines: [{ variantId: variant.id, quantity: 1, priceCents: 1000 }],
      })
    );

    const quote = await sendQuote(created.id);

    expect(quote.status).toBe('sent');
    expect((await getQuote(created.id)).status).toBe('sent');
    await expect(sendQuote('missing')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('updateQuoteStatus validates status', () => {
    expect(() => parseUpdateQuoteStatusInput({ status: 'bogus' })).toThrow(
      /Invalid quote status/
    );
  });

  it('serializeQuote includes nested company and lines', () => {
    const serialized = serializeQuote({
      id: 'quo_1',
      quoteNumber: 'QUO-1',
      companyId: 'co_1',
      customerId: null,
      status: 'draft',
      currency: 'USD',
      subtotalCents: 500,
      totalCents: 500,
      notes: null,
      orderId: null,
      expiresAt: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      company: { id: 'co_1', name: 'Acme' },
      lines: [
        {
          id: 'line_1',
          variantId: 'var_1',
          quantity: 1,
          priceCents: 500,
          titleSnapshot: 'Widget',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
        },
      ],
    });

    expect(serialized.company?.name).toBe('Acme');
    expect(serialized.lines).toHaveLength(1);
  });
});
