import config from '#/libs/config';
import { formatPrice } from '#/core/currency/format';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import { CARD, TEXT_SM } from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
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
      >
        <EmailHeading>{heading}</EmailHeading>
        <EmailSubheading>
          {t('orderRefunded.subheading', { orderNumber })}
        </EmailSubheading>

        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT_SM}>
            {t('orderRefunded.amount')}:{' '}
            <strong>{formatPrice(amountCents, currency, locale)}</strong>
          </p>
        </Section>

        <EmailFooterLink url={url} />
      </EmailLayout>
    );
  };
}
