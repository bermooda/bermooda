import { PLATFORM_NAME } from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { CARD_COMPACT, LIST, LIST_ITEM } from '#/emails/components/styles.js';
import { emailT } from '#/emails/i18n.server.js';

/**
 * Welcome email after sign-up
 *
 * @param {import('remix/component').Handle<{
 *   locale?: string,
 *   name?: string,
 *   getStartedUrl: string,
 * }>} handle
 */
export default function WelcomeEmail(handle) {
  return () => {
    const { locale = 'en', name = 'there', getStartedUrl } = handle.props;
    const t = emailT(locale);
    const platformName = PLATFORM_NAME;

    return (
      <EmailLayout
        locale={locale}
        preview={t('authWelcome.preview', { name })}
        heading={t('authWelcome.heading', { platformName })}
        subheading={t('authWelcome.subheading', { name })}
        linkUrl={getStartedUrl}
      >
        <Card style={CARD_COMPACT}>
          <Text>{t('authWelcome.body')}</Text>
          <ul className="dark-mode-text" style={LIST}>
            <li style={LIST_ITEM}>{t('authWelcome.list.profile')}</li>
            <li style={LIST_ITEM}>{t('authWelcome.list.dashboard')}</li>
            <li style={LIST_ITEM}>{t('authWelcome.list.build')}</li>
          </ul>
        </Card>
        <EmailButton url={getStartedUrl}>{t('authWelcome.cta')}</EmailButton>
      </EmailLayout>
    );
  };
}
