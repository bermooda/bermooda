import { PLATFORM_NAME } from '#/libs/config';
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
 *   name?: string,
 *   resetUrl: string,
 * }>} handle
 */
export default function PasswordResetAdminEmail(handle) {
  return () => {
    const { locale = 'en', name = 'there', resetUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout preview={t('passwordResetAdmin.preview', { platformName })}>
        <EmailHeading>{t('passwordResetAdmin.heading')}</EmailHeading>
        <EmailSubheading>
          {t('passwordResetAdmin.subheading', { name })}
        </EmailSubheading>
        <Section className="dark-mode-bg" style={CARD}>
          <p className="dark-mode-text" style={TEXT}>
            {t('passwordResetAdmin.body')}
          </p>
          <Section style={BUTTON_ROW}>
            <EmailButton url={resetUrl}>
              {t('passwordResetAdmin.cta')}
            </EmailButton>
          </Section>
          <p className="dark-mode-text" style={TEXT_SM_MUTED}>
            {t('passwordResetAdmin.warning')}
          </p>
        </Section>
        <EmailFooterLink url={resetUrl} />
      </EmailLayout>
    );
  };
}
