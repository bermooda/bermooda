import config, { PLATFORM_NAME } from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import { BUTTON_ROW, CARD, TEXT } from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   accountUrl?: string,
 *   shopName?: string,
 * }>} handle
 */
export default function CustomerWelcomeEmail(handle) {
  return () => {
    const {
      locale = 'en',
      name = 'there',
      accountUrl,
      shopName = PLATFORM_NAME,
    } = handle.props;
    const t = emailT(locale);
    const url = accountUrl ?? `${config.baseUrl}/account`;

    return (
      <EmailLayout
        preview={t('customerWelcome.preview', { shopName, name })}
        brandName={shopName}
      >
        <EmailHeading>
          {t('customerWelcome.heading', { shopName })}
        </EmailHeading>
        <EmailSubheading>
          {t('customerWelcome.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT}>
            {t('customerWelcome.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={url}>{t('customerWelcome.cta')}</EmailButton>
          </Section>
        </Section>
        <EmailFooterLink url={url} />
      </EmailLayout>
    );
  };
}
