import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { TEXT_SM_MUTED } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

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
        locale={locale}
        brandName={brandName}
        preview={t('passwordResetCustomer.preview')}
        heading={t('passwordResetCustomer.heading')}
        subheading={t('passwordResetCustomer.subheading', { name })}
        linkUrl={resetUrl}
      >
        <Card>
          <Text>{t('passwordResetCustomer.body')}</Text>
          <EmailButton url={resetUrl}>
            {t('passwordResetCustomer.cta')}
          </EmailButton>
          <Text style={TEXT_SM_MUTED}>
            {t('passwordResetCustomer.warning')}
          </Text>
        </Card>
      </EmailLayout>
    );
  };
}
