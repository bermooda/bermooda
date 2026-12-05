import config from '#/libs/config';
import EmailLayout, { Card, Text } from '#/emails/components/layout';
import { TEXT_SM } from '#/emails/components/styles';
import { emailT } from '#/emails/i18n.server';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   orderNumber: string,
 *   orderUrl?: string,
 * }>} handle
 */
export default function ReturnReceivedEmail(handle) {
  return () => {
    const { locale = 'en', orderNumber, orderUrl, brandName } = handle.props;
    const t = emailT(locale);
    const url = orderUrl ?? `${config.baseUrl}/account/orders`;
    const heading = t('returnReceived.heading');

    return (
      <EmailLayout
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
        heading={heading}
        subheading={t('returnReceived.subheading', { orderNumber })}
        linkUrl={url}
      >
        <Card>
          <Text style={TEXT_SM}>{t('returnReceived.body')}</Text>
        </Card>
      </EmailLayout>
    );
  };
}
