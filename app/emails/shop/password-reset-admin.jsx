import { PLATFORM_NAME } from '#/libs/config';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout';
import { TEXT_SM_MUTED } from '#/emails/components/styles';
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
      <EmailLayout
        preview={t('passwordResetAdmin.preview', { platformName })}
        heading={t('passwordResetAdmin.heading')}
        subheading={t('passwordResetAdmin.subheading', { name })}
        linkUrl={resetUrl}
      >
        <Card>
          <Text>{t('passwordResetAdmin.body')}</Text>
          <EmailButton url={resetUrl}>
            {t('passwordResetAdmin.cta')}
          </EmailButton>
          <Text style={TEXT_SM_MUTED}>{t('passwordResetAdmin.warning')}</Text>
        </Card>
      </EmailLayout>
    );
  };
}
