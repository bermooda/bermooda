// app/ui/admin/loyalty-page.jsx
// /admin/loyalty (port of app/routes/admin/loyalty/index.jsx, same markup
// and classes): the loyalty program settings.

import { Card } from '#/ui/admin/card.jsx';
import { PageHeader } from '#/ui/admin/page-header.jsx';
import { SuccessAlert } from '#/ui/admin/public/alert.jsx';
import { getT } from '#/ui/app-context.jsx';
import { Field, Input } from '#/ui/public/form.jsx';
import { PendingButton } from '#/ui/public/pending-button.jsx';

/**
 * @param {import('remix/component').Handle<{
 *   config: {
 *     enabled: boolean,
 *     pointsPerDollar: number,
 *     redemptionRateCents: number,
 *     referralBonusPoints: number,
 *   },
 *   actionData?: { ok?: boolean },
 * }>} handle
 */
export function AdminLoyaltyPage(handle) {
  return () => {
    const t = getT(handle);
    const { config, actionData } = handle.props;

    return (
      <div>
        <PageHeader
          title={t('admin.loyalty.index.title')}
          subtitle={t('admin.loyalty.index.subtitle')}
        />

        <Card className="max-w-lg">
          <form method="post" className="space-y-4">
            <input type="hidden" name="intent" value="save-settings" />
            <label className="text-text flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={config.enabled}
              />
              {t('admin.loyalty.index.enable')}
            </label>
            <Field
              label={t('admin.loyalty.index.pointsPerDollar')}
              htmlFor="points-per-dollar"
            >
              <Input
                id="points-per-dollar"
                name="pointsPerDollar"
                type="number"
                min="0"
                defaultValue={config.pointsPerDollar}
              />
            </Field>
            <Field
              label={t('admin.loyalty.index.redemptionRate')}
              htmlFor="redemption-rate"
            >
              <Input
                id="redemption-rate"
                name="redemptionRateCents"
                type="number"
                min="1"
                defaultValue={config.redemptionRateCents}
              />
            </Field>
            <Field
              label={t('admin.loyalty.index.referralBonus')}
              htmlFor="referral-bonus"
            >
              <Input
                id="referral-bonus"
                name="referralBonusPoints"
                type="number"
                min="0"
                defaultValue={config.referralBonusPoints}
              />
            </Field>

            <SuccessAlert
              message={
                actionData?.ok ? t('admin.loyalty.index.settingsSaved') : null
              }
            />

            <PendingButton>
              {t('admin.loyalty.index.saveSettings')}
            </PendingButton>
          </form>
        </Card>
      </div>
    );
  };
}
