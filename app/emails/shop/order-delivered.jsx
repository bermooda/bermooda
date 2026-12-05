import config from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import { BUTTON_ROW, CARD_SUCCESS, TEXT_SM } from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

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
        brandName={brandName}
        preview={`${heading} — ${orderNumber}`}
      >
        <EmailHeading>{heading}</EmailHeading>
        <EmailSubheading>
          {t('orderDelivered.subheading', { orderNumber })}
        </EmailSubheading>

        <Section className="dark-mode-bg" style={CARD_SUCCESS}>
          <p className="dark-mode-text" style={TEXT_SM}>
            {t('orderDelivered.body')}
          </p>
        </Section>

        <Section style={BUTTON_ROW}>
          <EmailButton url={url}>{t('orderDelivered.cta')}</EmailButton>
        </Section>
        <EmailFooterLink url={url} />
      </EmailLayout>
    );
  };
}
