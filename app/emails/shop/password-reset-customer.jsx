import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW,
  CARD,
  TEXT,
  TEXT_SM_MUTED,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   brandName?: string,
 *   name?: string,
 *   resetUrl: string,
 * }>} handle
 */
export default function PasswordResetCustomerEmail(handle) {
  return () => {
    const { locale = 'en', name = 'there', resetUrl, brandName } = handle.props;
    const t = emailT(locale);

    return (
      <EmailLayout
        brandName={brandName}
        preview={t('passwordResetCustomer.preview')}
      >
        <EmailHeading>{t('passwordResetCustomer.heading')}</EmailHeading>
        <EmailSubheading>
          {t('passwordResetCustomer.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT}>
            {t('passwordResetCustomer.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={resetUrl}>
              {t('passwordResetCustomer.cta')}
            </EmailButton>
          </Section>
          <p className="dark-mode-text" style={TEXT_SM_MUTED}>
            {t('passwordResetCustomer.warning')}
          </p>
        </Section>
        <EmailFooterLink url={resetUrl} />
      </EmailLayout>
    );
  };
}
