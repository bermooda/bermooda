// /admin/customers/:id: customer detail (profile form, addresses, store
// credit, consent and GDPR actions, order history) and the `customer.detail`
// plugin blocks.

import { createController } from 'remix/router';

import { adminAuthContext } from '#/libs/auth/admin/index.server.js';
import { handleError } from '#/libs/error/index.server.js';
import { getAdminSlotBlockComponents } from '#/core/admin/slots/index.server.js';
import { recordAdminAudit } from '#/core/audit/index.server.js';
import {
  deleteAddress,
  getCustomer,
  getCustomerAdminDetail,
  setDefaultAddress,
  updateCustomer,
} from '#/core/customers/index.server.js';
import {
  exportCustomerData,
  eraseCustomer,
  getCustomerConsentSummary,
  parseUpdateConsentFormData,
  updateCustomerConsent,
} from '#/core/gdpr/index.server.js';
import {
  DEFAULT_CURRENCY,
  SETTING_KEYS,
  get as getSetting,
} from '#/core/settings/index.server.js';
import {
  getCustomerStoreCreditSummary,
  issueStoreCredit,
  listLedgerEntries,
  parseIssueStoreCreditInput,
} from '#/core/store-credit/index.server.js';

import { routes } from '#/routes.js';
import { CUSTOMER_INTENT_PERMISSIONS } from '#/ui/admin/access.js';
import { AdminCustomerPage } from '#/ui/admin/customers-page.jsx';
import {
  AdminShellKey,
  renderAdminPage,
  renderForbiddenPage,
} from '#/ui/admin/page.server.jsx';
import { renderStatusPage } from '#/ui/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { ok?: boolean, error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const { id } = context.params;
  const customer = await getCustomerAdminDetail(id);
  if (!customer) return renderStatusPage(context, 404);

  const [consentSummary, storeCreditSummary, storeCreditLedger, shopCurrency] =
    await Promise.all([
      getCustomerConsentSummary(id),
      getCustomerStoreCreditSummary(id),
      listLedgerEntries(id, { limit: 20 }),
      getSetting(SETTING_KEYS.DEFAULT_CURRENCY),
    ]);

  const detail = {
    id: customer.id,
    email: customer.email,
    name: customer.name ?? null,
    phone: customer.phone ?? null,
    preferredLocale: customer.preferredLocale ?? null,
    createdAt: customer.createdAt.toISOString(),
    addresses: customer.addresses.map((a) => ({
      id: a.id,
      firstName: a.firstName,
      lastName: a.lastName,
      company: a.company ?? null,
      line1: a.line1,
      line2: a.line2 ?? null,
      city: a.city,
      state: a.state ?? null,
      postalCode: a.postalCode ?? null,
      country: a.country,
      phone: a.phone ?? null,
      isDefault: a.isDefault,
    })),
    orders: customer.orders.map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      currency: o.currency,
      totalCents: o.totalCents,
      createdAt: o.createdAt.toISOString(),
    })),
    consent: consentSummary.consent,
    erasedAt: consentSummary.erasedAt,
  };
  const slotBlocks = await getAdminSlotBlockComponents('customer.detail', {
    customer: detail,
  });

  return renderAdminPage(
    context,
    AdminCustomerPage,
    {
      customer: detail,
      storeCredit: {
        // Ledgers have no currency of their own; they are kept in the shop's.
        currency: shopCurrency ?? DEFAULT_CURRENCY,
        balanceCents: storeCreditSummary.balance,
        entries: storeCreditLedger.entries.map((entry) => ({
          id: entry.id,
          amountCents: entry.amountCents,
          balanceAfterCents: entry.balanceAfterCents,
          reason: entry.reason ?? null,
          referenceType: entry.referenceType ?? null,
          referenceId: entry.referenceId ?? null,
          createdAt: entry.createdAt.toISOString(),
        })),
        total: storeCreditLedger.total,
      },
      slotBlocks,
      actionData,
    },
    { heading: detail.name ?? detail.email, status }
  );
}

/**
 * Runs one intent. Returns `{ ok: true }`, `{ error }` for the form, or a
 * `Response` (the data export download).
 *
 * @param {import('remix/router').RequestContext} context
 * @param {FormData} formData
 * @returns {Promise<{ ok?: boolean, error?: string } | Response>}
 */
async function runIntent(context, formData) {
  const user = context.get(adminAuthContext);
  const { id } = context.params;
  const intent = formData.get('intent');

  if (intent === 'update-customer') {
    const name = formData.get('name')?.toString().trim() || null;
    const phone = formData.get('phone')?.toString().trim() || null;
    const preferredLocale =
      formData.get('preferredLocale')?.toString().trim() || null;

    const before = await getCustomer(id);
    const beforeProfile = before
      ? {
          name: before.name,
          phone: before.phone,
          preferredLocale: before.preferredLocale,
        }
      : null;

    await updateCustomer(id, { name, phone, preferredLocale });
    await recordAdminAudit({
      user,
      action: 'customer.updated',
      entityType: 'customer',
      entityId: id,
      diff: {
        before: beforeProfile,
        after: { name, phone, preferredLocale },
      },
    });
    return { ok: true };
  }

  if (intent === 'set-default-address') {
    const addressId = formData.get('addressId')?.toString();
    if (!addressId) return { error: 'Missing addressId.' };

    await setDefaultAddress(addressId, id);
    await recordAdminAudit({
      user,
      action: 'customer.address.default_set',
      entityType: 'address',
      entityId: addressId,
      metadata: { customerId: id },
    });
    return { ok: true };
  }

  if (intent === 'delete-address') {
    const addressId = formData.get('addressId')?.toString();
    if (!addressId) return { error: 'Missing addressId.' };

    await deleteAddress(addressId, id);
    await recordAdminAudit({
      user,
      action: 'customer.address.deleted',
      entityType: 'address',
      entityId: addressId,
      metadata: { customerId: id },
    });
    return { ok: true };
  }

  if (intent === 'issue-store-credit') {
    const input = parseIssueStoreCreditInput({
      amountCents: formData.get('amountCents'),
      reason: formData.get('reason'),
    });
    if (!input.amountCents || input.amountCents <= 0) {
      return { error: 'Enter a credit amount greater than zero.' };
    }

    try {
      await issueStoreCredit(id, {
        ...input,
        referenceType: 'admin',
        referenceId: user.id,
      });
    } catch (err) {
      return { error: err.message };
    }
    await recordAdminAudit({
      user,
      action: 'customer.store_credit.issued',
      entityType: 'customer',
      entityId: id,
      metadata: { amountCents: input.amountCents, reason: input.reason },
    });
    return { ok: true };
  }

  if (intent === 'update-consent') {
    const consents = parseUpdateConsentFormData(formData);
    await updateCustomerConsent(id, consents);
    await recordAdminAudit({
      user,
      action: 'customer.consent.updated',
      entityType: 'customer',
      entityId: id,
      metadata: consents,
    });
    return { ok: true };
  }

  if (intent === 'export-data') {
    const data = await exportCustomerData(id);
    await recordAdminAudit({
      user,
      action: 'customer.data_exported',
      entityType: 'customer',
      entityId: id,
    });
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="customer-${id}-export.json"`,
      },
    });
  }

  if (intent === 'erase-customer') {
    let result;
    try {
      result = await eraseCustomer(id);
    } catch (err) {
      return { error: err.message };
    }
    await recordAdminAudit({
      user,
      action: 'customer.erased',
      entityType: 'customer',
      entityId: id,
      metadata: { anonymizedEmail: result.anonymizedEmail },
    });
    return { ok: true };
  }

  return { error: 'Unknown intent.' };
}

export default createController(routes.admin.customers.$id, {
  actions: {
    show: (context) => render(context),
    async action(context) {
      const formData = await context.request.formData();
      const permission =
        CUSTOMER_INTENT_PERMISSIONS[formData.get('intent')?.toString()];
      if (permission && !context.get(AdminShellKey).can(permission)) {
        return renderForbiddenPage(context);
      }

      let result;
      try {
        result = await runIntent(context, formData);
      } catch (err) {
        const handled = handleError(err, {
          message: 'Admin customer update failed',
          source: 'admin/customers/:id',
          metadata: { intent: formData.get('intent')?.toString() },
        });
        result = { error: handled.data.error };
      }
      if (result instanceof Response) return result;
      return render(context, {
        actionData: result,
        status: result.error ? 400 : 200,
      });
    },
  },
});
