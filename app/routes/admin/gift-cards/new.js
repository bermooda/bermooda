// /admin/gift-cards/new: issue a gift card (code, balance, currency).

import { redirect } from 'remix/response/redirect';
import { createController } from 'remix/router';

import { handleError } from '#/libs/error/index.server.js';
import {
  currencyInputStep,
  parseDecimalToCents,
} from '#/core/currency/format.js';
import {
  getIssueGiftCardInputError,
  issueGiftCard,
  parseIssueGiftCardInput,
} from '#/core/gift-cards/index.server.js';
import {
  DEFAULT_CURRENCY,
  SETTING_KEYS,
  get as getSetting,
  getEnabledCurrencies,
} from '#/core/settings/index.server.js';

import { routes } from '#/routes.js';
import { AdminNewGiftCardPage } from '#/ui/admin/gift-cards-page.jsx';
import { renderAdminPage } from '#/ui/admin/page.server.jsx';

/**
 * @param {import('remix/router').RequestContext} context
 * @param {{ actionData?: { error?: string }, status?: number }} [submission]
 */
async function render(context, { actionData, status } = {}) {
  const [currencies, defaultCurrency] = await Promise.all([
    getEnabledCurrencies(),
    getSetting(SETTING_KEYS.DEFAULT_CURRENCY),
  ]);
  return renderAdminPage(
    context,
    AdminNewGiftCardPage,
    {
      currencies,
      defaultCurrency: defaultCurrency ?? DEFAULT_CURRENCY,
      // The island cannot import `#/core`: the steps come with the page.
      steps: Object.fromEntries(
        currencies.map((code) => [code, currencyInputStep(code)])
      ),
      actionData,
    },
    { heading: (t) => t('admin.giftCards.new.title'), status }
  );
}

/** @param {import('remix/router').RequestContext} context */
async function action(context) {
  const formData = await context.request.formData();
  const fail = (error) =>
    render(context, { actionData: { error }, status: 400 });
  // The form takes a decimal amount in the major unit ("50.00"); the admin
  // API keeps accepting `balanceCents`.
  const input = parseIssueGiftCardInput({
    code: formData.get('code'),
    balanceCents: parseDecimalToCents(formData.get('balance')) ?? 0,
    currency: formData.get('currency'),
  });

  const inputError = getIssueGiftCardInputError(input);
  if (inputError) return fail(inputError);

  try {
    await issueGiftCard(input);
  } catch (err) {
    if (err.code === 'GIFT_CARD_CODE_EXISTS') return fail(err.message);
    const handled = handleError(err, {
      message: 'Admin gift card issue failed',
      source: 'admin/gift-cards/new',
    });
    return fail(handled.data.error);
  }
  return redirect(routes.admin.giftCards.index.href(), 302);
}

export default createController(routes.admin.giftCards.new, {
  actions: {
    index: (context) => render(context),
    action,
  },
});
