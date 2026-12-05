import config from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import { BUTTON_ROW, CARD, TEXT_SM } from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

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
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
      >
        <EmailHeading>{heading}</EmailHeading>
        <EmailSubheading>
          {t('orderShipped.subheading', { orderNumber })}
        </EmailSubheading>

        <Section className="dark-mode-bg" style={CARD}>
          {carrier && (
            <p className="dark-mode-text" style={TEXT_SM}>
              {t('orderShipped.carrier')}: <strong>{carrier}</strong>
            </p>
          )}
          {trackingNumber && (
            <p className="dark-mode-text" style={TEXT_SM}>
              {t('orderShipped.tracking')}: <strong>{trackingNumber}</strong>
            </p>
          )}
        </Section>

        <Section style={BUTTON_ROW}>
          <EmailButton url={url}>{t('orderShipped.cta')}</EmailButton>
        </Section>
        <EmailFooterLink url={orderUrl ?? `${config.baseUrl}/account/orders`} />
      </EmailLayout>
    );
  };
}
