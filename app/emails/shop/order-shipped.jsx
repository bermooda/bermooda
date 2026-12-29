import config from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { TEXT_SM } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   orderNumber: string,
 *   orderUrl?: string,
 *   carrier?: string,
 *   trackingNumber?: string,
 *   trackingUrl?: string,
 * }>} handle
 */
export default function OrderShippedEmail(handle) {
  return () => {
    const {
      locale = 'en',
      orderNumber,
      orderUrl,
      carrier,
      trackingNumber,
      trackingUrl,
      brandName,
    } = handle.props;
    const t = emailT(locale);
    const url = trackingUrl ?? orderUrl ?? `${config.baseUrl}/account/orders`;
    const heading = t('orderShipped.heading');

    return (
      <EmailLayout
        locale={locale}
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
        heading={heading}
        subheading={t('orderShipped.subheading', { orderNumber })}
        linkUrl={orderUrl ?? `${config.baseUrl}/account/orders`}
      >
        <Card>
          {carrier && (
            <Text style={TEXT_SM}>
              {t('orderShipped.carrier')}: <strong>{carrier}</strong>
            </Text>
          )}
          {trackingNumber && (
            <Text style={TEXT_SM}>
              {t('orderShipped.tracking')}: <strong>{trackingNumber}</strong>
            </Text>
          )}
        </Card>

        <EmailButton url={url}>{t('orderShipped.cta')}</EmailButton>
      </EmailLayout>
    );
  };
}
