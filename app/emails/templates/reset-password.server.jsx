import { PLATFORM_NAME } from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import {
  CARD_COMPACT,
  TEXT_LEAD,
  TEXT_SPACED,
} from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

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
      <EmailLayout
        locale={locale}
        preview={t('authResetPassword.preview', { platformName })}
        heading={t('authResetPassword.heading')}
        subheading={t('authResetPassword.subheading', { name })}
        linkUrl={resetUrl}
      >
        <Card style={CARD_COMPACT}>
          <Text style={TEXT_LEAD}>{t('authResetPassword.body')}</Text>
          <EmailButton url={resetUrl}>{t('authResetPassword.cta')}</EmailButton>
          <Text style={TEXT_SPACED}>{t('authResetPassword.expiry')}</Text>
          <Text>{t('authResetPassword.ignore')}</Text>
        </Card>
      </EmailLayout>
    );
  };
}
