import { PLATFORM_NAME } from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import {
  CARD_COMPACT,
  LIST,
  LIST_ITEM,
  TEXT_LEAD,
  TEXT_SPACED,
} from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * Email template for verifying a new account's email address
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   verificationUrl: string,
 * }>} handle
 */
export default function VerifyEmailTemplate(handle) {
  return () => {
    const { locale = 'en', name = 'there', verificationUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout
        locale={locale}
        preview={t('authVerify.preview', { platformName })}
        heading={t('authVerify.heading', { platformName })}
        subheading={t('authVerify.subheading', { name })}
        linkUrl={verificationUrl}
      >
        <Card style={CARD_COMPACT}>
          <Text style={TEXT_LEAD}>{t('authVerify.body')}</Text>
          <EmailButton url={verificationUrl}>{t('authVerify.cta')}</EmailButton>
          <Text style={TEXT_SPACED}>{t('authVerify.expiry')}</Text>
          <Text>{t('authVerify.after')}</Text>
          <ul className="dark-mode-text" style={LIST}>
            <li style={LIST_ITEM}>{t('authVerify.list.profile')}</li>
            <li style={LIST_ITEM}>{t('authVerify.list.dashboard')}</li>
            <li style={LIST_ITEM}>{t('authVerify.list.build')}</li>
          </ul>
        </Card>
      </EmailLayout>
    );
  };
}
