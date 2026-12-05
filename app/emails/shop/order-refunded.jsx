import config from '#/libs/config';
import { formatPrice } from '#/core/currency/format';
import EmailLayout, { Card, Text } from '#/emails/components/layout';
import { TEXT_SM } from '#/emails/components/styles';
import { emailT } from '#/emails/i18n.server';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   orderNumber: string,
 *   orderUrl?: string,
 *   amountCents?: number,
 *   currency?: string,
 * }>} handle
 */
export default function OrderRefundedEmail(handle) {
  return () => {
    const {
      locale = 'en',
      orderNumber,
      orderUrl,
      amountCents = 0,
      currency = 'USD',
      brandName,
    } = handle.props;
    const t = emailT(locale);
    const url = orderUrl ?? `${config.baseUrl}/account/orders`;
    const heading = t('orderRefunded.heading');

    return (
      <EmailLayout
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
        heading={heading}
        subheading={t('orderRefunded.subheading', { orderNumber })}
        linkUrl={url}
      >
        <Card>
          <Text style={TEXT_SM}>
            {t('orderRefunded.amount')}:{' '}
            <strong>{formatPrice(amountCents, currency, locale)}</strong>
          </Text>
        </Card>
      </EmailLayout>
    );
  };
}
