import { PLATFORM_NAME } from '#/libs/config';
import EmailButton from '#/emails/components/button';
import EmailFooterLink from '#/emails/components/footer-link';
import EmailHeading from '#/emails/components/heading';
import EmailLayout from '#/emails/components/layout';
import { Section } from '#/emails/components/primitives';
import {
  BUTTON_ROW,
  CARD_COMPACT,
  TEXT,
  TEXT_LEAD,
  TEXT_SPACED,
} from '#/emails/components/styles';
import EmailSubheading from '#/emails/components/subheading';
import { emailT } from '#/emails/i18n.server';

/**
 * Email template for resetting password
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   resetUrl: string,
 * }>} handle
 */
export default function ResetPasswordTemplate(handle) {
  return () => {
    const { locale = 'en', name = 'there', resetUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('authResetPassword.preview', { platformName })}>
        <EmailHeading>{t('authResetPassword.heading')}</EmailHeading>
        <EmailSubheading>
          {t('authResetPassword.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD_COMPACT}>
          <p className="dark-mode-text" style={TEXT_LEAD}>
            {t('authResetPassword.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={resetUrl}>
              {t('authResetPassword.cta')}
            </EmailButton>
          </Section>
          <p className="dark-mode-text" style={TEXT_SPACED}>
            {t('authResetPassword.expiry')}
          </p>
          <p className="dark-mode-text" style={TEXT}>
            {t('authResetPassword.ignore')}
          </p>
        </Section>
        <EmailFooterLink url={resetUrl} />
      </EmailLayout>
    );
  };
}
