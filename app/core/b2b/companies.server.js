// app/core/b2b/companies.server.js
// B2B company accounts: parse/serialize helpers and CRUD.

import { eq } from 'drizzle-orm';

import { countWhere } from '#/libs/db/count/index.server.js';
import { containsFilter } from '#/libs/db/filters/index.server.js';
import db from '#/libs/db/index.server.js';
import {
  buildPaginationMeta,
  buildPagination,
  parseListPagination,
  readQueryParam,
} from '#/libs/db/pagination/index.server.js';
import {
  Company,
  CompanyMember,
  Quote,
  QuoteLine,
} from '#/libs/db/schema/index.server.js';
import { serializeQuote } from '#/core/b2b/shared.server.js';

export const COMPANY_MEMBER_ROLES = ['buyer', 'admin'];

export const DEFAULT_COMPANY_LIST_LIMIT = 20;
export const MAX_COMPANY_LIST_RESULTS = 100;

const COMPANY_MEMBER_ROLE_SET = new Set(COMPANY_MEMBER_ROLES);

/** Member and quote counts of a company (`_count` once loaded). */
const COMPANY_COUNTS = {
  memberCount: (company) =>
    db.$count(CompanyMember, eq(CompanyMember.companyId, company.id)),
  quoteCount: (company) => db.$count(Quote, eq(Quote.companyId, company.id)),
};

/** Relational-query options for the company list. */
const COMPANY_LIST_QUERY = { extras: COMPANY_COUNTS };

/** Relational-query options for the company detail. */
const COMPANY_DETAIL_QUERY = {
  extras: COMPANY_COUNTS,
  with: {
    members: {
      with: {
        customer: { columns: { id: true, email: true, name: true } },
      },
    },
    quotes: {
      orderBy: { createdAt: 'desc' },
      limit: 20,
      extras: {
        lineCount: (quote) =>
          db.$count(QuoteLine, eq(QuoteLine.quoteId, quote.id)),
      },
    },
  },
};

/**
 * Turn the `*Count` extras of a company (and its quotes) into `_count`.
 *
 * @param {Record<string, any>} record
 */
function withCompanyCounts({ memberCount, quoteCount, ...record }) {
  return {
    ...record,
    ...(memberCount !== undefined
      ? {
          _count: {
            members: Number(memberCount),
            quotes: Number(quoteCount),
          },
        }
      : {}),
    ...(record.quotes
      ? {
          quotes: record.quotes.map(({ lineCount, ...quote }) => ({
            ...quote,
            _count: { lines: Number(lineCount) },
          })),
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// Input parsing
// ---------------------------------------------------------------------------

/**
 * Parse company list query params from URLSearchParams or a plain object.
 *
 * @param {URLSearchParams|Record<string, string|undefined|null>} [source]
 * @returns {{ page: number, limit: number, q?: string, active?: boolean }}
 */
export function parseCompanyListParams(source = {}) {
  const { page, limit } = parseListPagination(source, {
    limit: DEFAULT_COMPANY_LIST_LIMIT,
    max: MAX_COMPANY_LIST_RESULTS,
  });
  const q = readQueryParam(source, 'q')?.trim();
  const active = readQueryParam(source, 'active');

  return {
    page,
    limit,
    ...(q ? { q } : {}),
    ...(active === 'true' || active === 'false'
      ? { active: active === 'true' }
      : {}),
  };
}

/**
 * Build a relational-query where clause for company list filters.
 *
 * @param {{ q?: string, active?: boolean }} filters
 */
export function buildCompanyWhere({ q, active } = {}) {
  const where = {};
  const query = q?.trim();
  if (query) {
    where.OR = [
      { name: containsFilter(query) },
      { taxId: containsFilter(query) },
    ];
  }
  if (active !== undefined) {
    where.active = active;
  }
  return where;
}

/**
 * Parse create-company payload from admin/API input.
 *
 * @param {object} input
 */
export function parseCreateCompanyInput(input = {}) {
  const name = input.name?.toString().trim();
  const taxId = input.taxId?.toString().trim() || null;
  const netTermsDays =
    input.netTermsDays == null || input.netTermsDays === ''
      ? 30
      : typeof input.netTermsDays === 'number'
        ? input.netTermsDays
        : parseInt(String(input.netTermsDays), 10);
  const active =
    input.active === undefined
      ? true
      : input.active === true ||
        input.active === 'on' ||
        input.active === 'true';

  if (!name) {
    throw Object.assign(new Error('Company name is required.'), {
      code: 'NAME_REQUIRED',
    });
  }

  if (!Number.isFinite(netTermsDays) || netTermsDays < 0) {
    throw Object.assign(new Error('Net terms days must be a number.'), {
      code: 'NET_TERMS_INVALID',
    });
  }

  return { name, taxId, netTermsDays, active };
}

/**
 * Parse add-company-member payload from admin/API input.
 *
 * @param {object} input
 */
export function parseAddCompanyMemberInput(input = {}) {
  const companyId = input.companyId?.toString().trim();
  const customerId = input.customerId?.toString().trim();
  const role = input.role?.toString().trim() || 'buyer';

  if (!companyId) {
    throw Object.assign(new Error('companyId is required.'), {
      code: 'COMPANY_ID_REQUIRED',
    });
  }

  if (!customerId) {
    throw Object.assign(new Error('customerId is required.'), {
      code: 'CUSTOMER_ID_REQUIRED',
    });
  }

  if (!COMPANY_MEMBER_ROLE_SET.has(role)) {
    throw Object.assign(new Error('Invalid company member role.'), {
      code: 'ROLE_INVALID',
    });
  }

  return { companyId, customerId, role };
}

/**
 * Parse create-company form submission.
 *
 * @param {FormData} formData
 */
export function parseCreateCompanyForm(formData) {
  return parseCreateCompanyInput({
    name: formData.get('name'),
    taxId: formData.get('taxId'),
    netTermsDays: formData.get('netTermsDays'),
  });
}

/**
 * Parse add-company-member form submission.
 *
 * @param {FormData} formData
 */
export function parseAddCompanyMemberForm(formData) {
  return parseAddCompanyMemberInput({
    companyId: formData.get('companyId'),
    customerId: formData.get('customerId'),
    role: formData.get('role'),
  });
}

// ---------------------------------------------------------------------------
// Serialization
// ---------------------------------------------------------------------------

/**
 * Serialize a company for admin/API responses.
 *
 * @param {object} record
 */
export function serializeCompany(record) {
  return {
    id: record.id,
    name: record.name,
    taxId: record.taxId ?? null,
    netTermsDays: record.netTermsDays,
    active: record.active ?? true,
    createdAt: record.createdAt?.toISOString?.() ?? record.createdAt,
    updatedAt: record.updatedAt?.toISOString?.() ?? record.updatedAt,
    memberCount: record._count?.members ?? record.members?.length ?? undefined,
    quoteCount: record._count?.quotes ?? record.quotes?.length ?? undefined,
    members: record.members?.map((member) => ({
      id: member.id,
      role: member.role,
      createdAt: member.createdAt?.toISOString?.() ?? member.createdAt,
      customer: member.customer
        ? {
            id: member.customer.id,
            email: member.customer.email,
            name: member.customer.name ?? null,
          }
        : undefined,
    })),
    quotes: record.quotes?.map(serializeQuote),
  };
}

function throwCompanyNotFound(companyId) {
  throw Object.assign(new Error('Company not found.'), {
    code: 'NOT_FOUND',
    status: 404,
    companyId,
  });
}

/**
 * Load a company or throw NOT_FOUND.
 *
 * @param {string} companyId
 * @param {object|null} [query] relational-query options (`with`, `extras`);
 *   null loads the company alone
 */
export async function requireCompanyRecord(
  companyId,
  query = COMPANY_DETAIL_QUERY
) {
  const company = await db.query.company.findFirst({
    ...(query ?? {}),
    where: { id: companyId },
  });
  if (!company) throwCompanyNotFound(companyId);
  return withCompanyCounts(company);
}

// ---------------------------------------------------------------------------
// Queries and mutations
// ---------------------------------------------------------------------------

/**
 * List companies with optional search and pagination.
 *
 * @param {object} [options]
 * @returns {Promise<{ companies: object[], total: number, page: number, limit: number, totalPages: number }>}
 */
export async function listCompanies(options = {}) {
  const params =
    options.page != null || options.limit != null
      ? options
      : parseCompanyListParams(options);

  const {
    page: safePage,
    limit: safeLimit,
    offset,
  } = buildPagination({
    page: params.page,
    limit: params.limit,
    defaultLimit: DEFAULT_COMPANY_LIST_LIMIT,
    maxLimit: MAX_COMPANY_LIST_RESULTS,
  });
  const where = buildCompanyWhere(params);

  const [items, total] = await Promise.all([
    db.query.company.findMany({
      ...COMPANY_LIST_QUERY,
      where,
      orderBy: { name: 'asc' },
      offset,
      limit: safeLimit,
    }),
    countWhere('company', where),
  ]);

  return {
    companies: items.map((item) => serializeCompany(withCompanyCounts(item))),
    ...buildPaginationMeta({ page: safePage, limit: safeLimit, total }),
  };
}

/**
 * @param {string} id
 */
export async function getCompany(id) {
  const company = await requireCompanyRecord(id);
  return serializeCompany(company);
}

/**
 * @param {object} input
 */
export async function createCompany(input) {
  const data = parseCreateCompanyInput(input);
  const [company] = await db.insert(Company).values(data).returning();
  return serializeCompany(company);
}

/**
 * @param {object} input
 */
export async function addCompanyMember(input) {
  const { companyId, customerId, role } = parseAddCompanyMemberInput(input);

  await requireCompanyRecord(companyId, null);

  const customer = await db.query.customer.findFirst({
    where: { id: customerId },
    columns: { id: true },
  });
  if (!customer) {
    throw Object.assign(new Error('Customer not found.'), {
      code: 'CUSTOMER_NOT_FOUND',
      customerId,
    });
  }

  const existing = await db.query.companyMember.findFirst({
    where: { companyId, customerId },
  });
  if (existing) {
    throw Object.assign(new Error('Customer is already a company member.'), {
      code: 'MEMBER_EXISTS',
    });
  }

  const [created] = await db
    .insert(CompanyMember)
    .values({ companyId, customerId, role })
    .returning();
  const member = await db.query.companyMember.findFirst({
    where: { id: created.id },
    with: { customer: { columns: { id: true, email: true, name: true } } },
  });

  return {
    id: member.id,
    role: member.role,
    createdAt: member.createdAt.toISOString(),
    customer: {
      id: member.customer.id,
      email: member.customer.email,
      name: member.customer.name ?? null,
    },
  };
}

/**
 * Customers for the company member picker in admin.
 *
 * @param {{ limit?: number }} [options]
 */
export async function listCustomersForCompanyForm({ limit = 100 } = {}) {
  return db.query.customer.findMany({
    limit,
    orderBy: { createdAt: 'desc' },
    columns: { id: true, email: true, name: true },
  });
}

/**
 * Load data for the admin companies index page.
 *
 * @param {object} [params]
 */
export async function loadCompanyAdminIndexData(params = {}) {
  const [{ companies, total, page, limit }, customers] = await Promise.all([
    listCompanies({ ...params, limit: params.limit ?? 100 }),
    listCustomersForCompanyForm(),
  ]);

  return { companies, total, page, limit, customers };
}
