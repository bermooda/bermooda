import config, { PLATFORM_NAME } from '#/libs/config/index.js';
import EmailLayout, {
  Card,
  EmailButton,
  Text,
} from '#/emails/components/layout.jsx';
import { emailT } from '#/emails/i18n.server.js';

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
        locale={locale}
        preview={t('customerWelcome.preview', { shopName, name })}
        brandName={shopName}
        heading={t('customerWelcome.heading', { shopName })}
        subheading={t('customerWelcome.subheading', { name })}
        linkUrl={url}
      >
        <Card>
          <Text>{t('customerWelcome.body')}</Text>
          <EmailButton url={url}>{t('customerWelcome.cta')}</EmailButton>
        </Card>
      </EmailLayout>
    );
  };
}
