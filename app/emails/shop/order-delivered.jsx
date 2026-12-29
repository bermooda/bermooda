import config from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { CARD_SUCCESS, TEXT_SM } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   orderNumber: string,
 *   orderUrl?: string,
 * }>} handle
 */
export default function OrderDeliveredEmail(handle) {
  return () => {
    const { locale = 'en', orderNumber, orderUrl, brandName } = handle.props;
    const t = emailT(locale);
    const url = orderUrl ?? `${config.baseUrl}/account/orders`;
    const heading = t('orderDelivered.heading');

    return (
      <EmailLayout
        locale={locale}
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
        heading={heading}
        subheading={t('orderDelivered.subheading', { orderNumber })}
        linkUrl={url}
      >
        <Card style={CARD_SUCCESS}>
          <Text style={TEXT_SM}>{t('orderDelivered.body')}</Text>
        </Card>

        <EmailButton url={url}>{t('orderDelivered.cta')}</EmailButton>
      </EmailLayout>
    );
  };
}
